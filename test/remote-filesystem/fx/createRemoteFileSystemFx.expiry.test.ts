// @vitest-environment jsdom
import { Deferred, Effect, Fiber } from "effect";
import { match } from "ts-pattern";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

for (const action of [
	"read",
	"write",
] as const) {
	it.effect(`an admitted ${action} that expires in flight renews only a replayable read`, () =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const path = "game/saves/game/current.serasave";
			fixture.objects.set(path, {
				bytes: Uint8Array.of(7),
				modifiedAtMs: 0,
			});
			const started = yield* Deferred.make<void>(),
				release = yield* Deferred.make<void>();
			const transferFn = fixture.dataFetchFn.getMockImplementation();
			if (transferFn === undefined) throw new Error("Missing transfer fixture.");
			fixture.dataFetchFn.mockImplementation(async (input, init) => {
				expect(init?.signal?.aborted).toBe(false);
				return transferFn(input, init);
			});
			fixture.dataFetchFn.mockImplementationOnce(async (_input, init) => {
				expect(init?.signal?.aborted).toBe(false);
				await Effect.runPromise(Deferred.succeed(started, undefined));
				await Effect.runPromise(Deferred.await(release));
				return new Response(null, {
					status: 403,
				});
			});
			const operation = match(action)
				.with("read", () => fixture.files.readFx(path))
				.with("write", () => fixture.files.writeFx(path, Uint8Array.of(9)))
				.exhaustive();
			const pending = yield* Effect.result(operation).pipe(Effect.forkChild);
			yield* Deferred.await(started);
			yield* TestClock.adjust(3_600_001);
			yield* Deferred.succeed(release, undefined);
			const result = yield* Fiber.join(pending);
			expect(result._tag).toBe(action === "write" ? "Failure" : "Success");
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(action === "write" ? 1 : 2);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(action === "write" ? 1 : 2);
			expect(fixture.objects.get(path)?.bytes).toEqual(Uint8Array.of(7));
		}),
	);
}
