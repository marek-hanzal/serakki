import { createHash } from "node:crypto";
import { Effect, ManagedRuntime, Result } from "effect";
import { expect, it, vi } from "vitest";
import { CloudBackend } from "~/application-backend/service/CloudBackend";

const persistFn = vi.hoisted(() => vi.fn<(candidate: unknown, hash: string) => void>());

vi.mock("~/hosted-publication/fx/createPostgresHostedPublicationFx", async () => {
	const { Effect } = await import("effect");
	return {
		createPostgresHostedPublicationFx: () =>
			Effect.succeed({
				listGamesFx: Effect.succeed([]),
				readGameFx: () => Effect.succeed([]),
				activateFx: (candidate: unknown, hash: string) =>
					Effect.sync(() => persistFn(candidate, hash)),
			}),
	};
});

it("pins activation to its build candidate and exact byte hash before any later request can replace them", async () => {
	const publication = '{\n "games": []\n}\n';
	const hash = createHash("sha256").update(publication).digest("hex");
	vi.stubGlobal("__SERAKKI_PUBLICATION_JSON__", publication);
	vi.stubGlobal("__SERAKKI_PUBLICATION_HASH__", hash);
	vi.stubEnv("DATABASE_URL", "");
	vi.stubEnv("SERAKKI_CATALOG_STORAGE", "[]");
	vi.stubEnv("SERAKKI_PUBLIC_ORIGIN", "https://packs.example.test");
	const fetchFn = vi.fn<typeof fetch>(async () =>
		Response.json({
			hash,
		}),
	);
	vi.stubGlobal("fetch", fetchFn);
	const { CloudLayer } = await import("~/application-backend/layer/CloudLayer");
	vi.stubGlobal("__SERAKKI_PUBLICATION_JSON__", '{"games":["other-build"]}');
	vi.stubGlobal("__SERAKKI_PUBLICATION_HASH__", "b".repeat(64));
	const runtime = ManagedRuntime.make(CloudLayer);
	try {
		const cloud = await runtime.runPromise(CloudBackend);
		const rejected = await runtime.runPromise(
			cloud.activatePublicationFx("b".repeat(64)).pipe(Effect.result),
		);
		expect(Result.isFailure(rejected) && rejected.failure).toMatchObject({
			reason: "candidate-mismatch",
		});
		expect(fetchFn).not.toHaveBeenCalled();
		expect(persistFn).not.toHaveBeenCalled();
		await runtime.runPromise(cloud.activatePublicationFx(hash));
		expect(fetchFn).toHaveBeenCalledWith(
			`https://packs.example.test/publication-receipts/${hash}.json`,
			expect.objectContaining({
				cache: "no-store",
			}),
		);
		expect(persistFn).toHaveBeenCalledExactlyOnceWith(
			{
				games: [],
			},
			hash,
		);
		const candidate = persistFn.mock.calls[0]?.[0];
		await runtime.runPromise(cloud.activatePublicationFx(hash));
		expect(persistFn.mock.calls[1]?.[0]).toBe(candidate);
	} finally {
		await runtime.dispose();
	}
});
