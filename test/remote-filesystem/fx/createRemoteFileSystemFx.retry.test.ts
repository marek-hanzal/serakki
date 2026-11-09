import { it as effectIt } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { expect, it, vi } from "vitest";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const createFilesFx = (signingFetchFn: typeof fetch, dataFetchFn: typeof fetch) =>
	Effect.gen(function* () {
		const connection: BackendConnection = {
			baseUrl: "https://app.example.test/api",
			fetchFn: signingFetchFn,
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
		};
		return yield* createRemoteFileSystemFx(connection, dataFetchFn);
	});

effectIt.effect(
	"keeps Game running through a minute of autosave signing cooldown and uploads only once",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const signingFetchFn = vi
					.fn<typeof fetch>()
					.mockRejectedValueOnce(
						new Response(null, {
							status: 429,
							headers: {
								"Retry-After": "60",
							},
						}),
					)
					.mockImplementationOnce(async (_input, init) =>
						Response.json(
							RemoteFileRequestSchema.array()
								.parse(JSON.parse(String(init?.body)))
								.map((request) => ({
									url: `https://storage.example.test/alice/${request.path}`,
									method: request.action === "write" ? "PUT" : "GET",
									prefix: "alice/",
									expiresAt: 3600,
								})),
						),
					);
				const dataFetchFn = vi.fn<typeof fetch>(async () => new Response(null));
				const files = yield* createFilesFx(signingFetchFn, dataFetchFn);
				const session = yield* Effect.acquireRelease(
					createGameSessionFx({
						config: prepareGameConfigFn(createJobTestConfig()),
						startPaused: true,
						save: {
							intervalMs: 0,
							writeFx: () =>
								files.writeFx(
									"game/saves/game/current.serasave",
									Uint8Array.of(1, 2),
								),
						},
					}),
					(session) => session.disposeWithoutSaveFx.pipe(Effect.orDie),
				);
				yield* TestClock.adjust(59_999);
				expect(signingFetchFn).toHaveBeenCalledTimes(1);
				expect(dataFetchFn).not.toHaveBeenCalled();
				expect(session.getFatalErrorFn()).toBeNull();
				yield* Effect.promise(() => Effect.runPromise(session.runFx(Effect.void)));
				yield* TestClock.adjust(1);
				expect(signingFetchFn).toHaveBeenCalledTimes(2);
				expect(signingFetchFn.mock.calls[0]?.[1]?.body).toBe(
					signingFetchFn.mock.calls[1]?.[1]?.body,
				);
				expect(dataFetchFn).toHaveBeenCalledTimes(1);
				expect(dataFetchFn.mock.calls[0]?.[1]?.method).toBe("PUT");
				expect(session.getFatalErrorFn()).toBeNull();
				yield* Effect.promise(() => Effect.runPromise(session.runFx(Effect.void)));
			}),
		),
);

effectIt.effect("retries a direct file read without repeating its settled signing request", () =>
	Effect.gen(function* () {
		const signingFetchFn = vi.fn<typeof fetch>(async () =>
			Response.json({
				url: "https://storage.example.test/alice/file.json",
				method: "GET",
				prefix: "alice/",
				expiresAt: 3600,
			}),
		);
		const dataFetchFn = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(
				new Response(null, {
					status: 429,
					headers: {
						"Retry-After": "60",
					},
				}),
			)
			.mockResolvedValueOnce(new Response(Uint8Array.of(1, 2)));
		const files = yield* createFilesFx(signingFetchFn, dataFetchFn);
		const pending = yield* files.readFx("file.json").pipe(Effect.forkChild);
		yield* TestClock.adjust(60_000);
		expect(yield* Fiber.join(pending)).toEqual(Uint8Array.of(1, 2));
		expect(signingFetchFn).toHaveBeenCalledTimes(1);
		expect(dataFetchFn).toHaveBeenCalledTimes(2);
	}),
);

it.each([
	"write",
	"remove",
] as const)("never replays a rejected S3 %s mutation", async (action) => {
	const path = "file.json";
	const method = action === "write" ? "PUT" : "DELETE";
	const signingFetchFn = vi.fn<typeof fetch>(async () =>
		Response.json({
			url: `https://storage.example.test/alice/${path}`,
			method,
			prefix: "alice/",
			expiresAt: Math.floor(Date.now() / 1000) + 300,
		}),
	);
	const dataFetchFn = vi.fn<typeof fetch>(
		async () =>
			new Response(null, {
				status: 429,
			}),
	);
	const files = await Effect.runPromise(createFilesFx(signingFetchFn, dataFetchFn));
	const operationFx =
		action === "write"
			? files.writeFx(path, Uint8Array.of(1))
			: files.removeFilesFx([
					path,
				]);
	expect((await Effect.runPromise(operationFx.pipe(Effect.result)))._tag).toBe("Failure");
	expect(signingFetchFn).toHaveBeenCalledTimes(1);
	expect(signingFetchFn.mock.calls[0]?.[1]?.method).toBe("POST");
	expect(JSON.parse(String(signingFetchFn.mock.calls[0]?.[1]?.body))).toEqual(
		action === "write"
			? {
					action,
					path,
					size: 1,
				}
			: {
					action,
					path,
				},
	);
	expect(dataFetchFn).toHaveBeenCalledTimes(1);
	expect(dataFetchFn.mock.calls[0]?.[1]?.method).toBe(method);
	expect(dataFetchFn.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});
