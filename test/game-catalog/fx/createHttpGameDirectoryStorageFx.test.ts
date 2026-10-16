import "~test/application-backend/serverfn/mockStartServerFunctions";
import { it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { expect, vi } from "vitest";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";

const connectionFn = (fetchFn: typeof fetch): BackendConnection => ({
	baseUrl: "https://app.example.test/api",
	clientId: "renderer",
	fetchFn,
	readyFx: Effect.void,
	subscribeSessionReplacedFn: () => () => {},
});

it.effect(
	"recovers explicitly replayable cloud catalog POST reads after a capacity rejection",
	() =>
		Effect.gen(function* () {
			const fetchFn = vi.fn<typeof fetch>(async () => {
				if (fetchFn.mock.calls.length % 2 === 1)
					throw new Response(null, {
						status: 429,
					});
				return Response.json([]);
			});
			const readFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
			const storage = yield* createHttpGameDirectoryStorageFx(
				connectionFn(fetchFn),
				readFetchFn,
			);
			for (const readFx of [
				storage.listFx,
				storage.readFx("game"),
			]) {
				const pending = yield* readFx.pipe(Effect.forkChild);
				yield* TestClock.adjust(1_000);
				expect(yield* Fiber.join(pending)).toEqual([]);
			}
			expect(fetchFn).toHaveBeenCalledTimes(4);
			expect(
				fetchFn.mock.calls.every(
					([input]) => input instanceof Request && input.method === "POST",
				),
			).toBe(true);
		}),
);

it.effect("never replays native resource acquisition or a catalog mutation", () =>
	Effect.gen(function* () {
		const fetchFn = vi.fn<typeof fetch>(async () => {
			throw new Response(null, {
				status: 429,
			});
		});
		const connection = connectionFn(fetchFn);
		const native = yield* createHttpGameDirectoryStorageFx(connection);
		expect((yield* native.readFx("game").pipe(Effect.result))._tag).toBe("Failure");
		expect(fetchFn).toHaveBeenCalledTimes(1);
		const readFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
		const cloud = yield* createHttpGameDirectoryStorageFx(connection, readFetchFn);
		expect((yield* cloud.removeFx("game").pipe(Effect.result))._tag).toBe("Failure");
		yield* TestClock.adjust(60_000);
		expect(fetchFn).toHaveBeenCalledTimes(2);
	}),
);
