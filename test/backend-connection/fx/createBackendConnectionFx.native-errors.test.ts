import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";

it("rejects a native raw session failure before publishing a backend connection", async () => {
	const scope = Effect.runSync(Scope.make());
	const fetchFn = vi.fn<typeof fetch>(
		async () =>
			new Response("Sign in", {
				status: 401,
				headers: {
					"x-serakki-test-raw": "true",
				},
			}),
	);
	try {
		const result = await Effect.runPromiseExit(
			createBackendConnectionFx({
				localClient: true,
				baseUrl: "https://app.example.test/api",
				fetchFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		expect(Exit.isFailure(result)).toBe(true);
		expect(fetchFn).toHaveBeenCalledOnce();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("rejects a native raw persistence failure instead of reporting the save mutation as settled", async () => {
	const scope = Effect.runSync(Scope.make());
	let available = true;
	const fetchFn = vi.fn<typeof fetch>(async () =>
		available
			? Response.json(null)
			: new Response("Persistence unavailable", {
					status: 503,
					headers: {
						"x-serakki-test-raw": "true",
					},
				}),
	);
	try {
		const connection = await Effect.runPromise(
			createBackendConnectionFx({
				localClient: true,
				baseUrl: "https://app.example.test/api",
				fetchFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const saves = Effect.runSync(createHttpGameSaveStorageFx(connection));
		available = false;
		const result = await Effect.runPromiseExit(
			saves.writeFx(
				{
					packageId: "project",
				},
				new Uint8Array([
					1,
					2,
				]),
			),
		);
		expect(Exit.isFailure(result)).toBe(true);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
