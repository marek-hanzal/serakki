import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

import { GameLoopLayerFx } from "~/game-tick/layer/GameLoopLayerFx";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { TickFx } from "~/game-tick/service/TickFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";

describe("GameLoop playback intent", () => {
	it.effect("keeps the latest intent while Tick and clock rebasing delay older requests", () =>
		Effect.gen(function* () {
			const advanceStarted = yield* Deferred.make<void>();
			const releaseAdvance = yield* Deferred.make<void>();
			const rebaseStarted = yield* Deferred.make<void>();
			const releaseRebase = yield* Deferred.make<void>();
			let advances = 0;
			let rebases = 0;
			let holdRebase = false;
			yield* Effect.gen(function* () {
				const loop = yield* GameLoopFx;
				yield* Deferred.await(advanceStarted);
				const pause = yield* loop.pause.pipe(
					Effect.forkScoped({
						startImmediately: true,
					}),
				);
				const resume = yield* loop.resume.pipe(
					Effect.forkScoped({
						startImmediately: true,
					}),
				);
				yield* Deferred.succeed(releaseAdvance, undefined);
				yield* Fiber.join(pause);
				yield* Fiber.join(resume);
				expect(rebases).toBe(1);
				yield* TestClock.adjust(100);
				expect(advances).toBe(2);

				yield* loop.pause;
				holdRebase = true;
				const delayedResume = yield* loop.resume.pipe(
					Effect.forkScoped({
						startImmediately: true,
					}),
				);
				yield* Deferred.await(rebaseStarted);
				const latestPause = yield* loop.pause.pipe(
					Effect.forkScoped({
						startImmediately: true,
					}),
				);
				yield* Deferred.succeed(releaseRebase, undefined);
				yield* Fiber.join(delayedResume);
				yield* Fiber.join(latestPause);
				yield* TestClock.adjust(1000);
				expect(advances).toBe(2);

				yield* loop.resume;
				yield* TestClock.adjust(100);
				expect(advances).toBe(4);
			}).pipe(
				Effect.provide(GameLoopLayerFx()),
				Effect.provideService(TickFx, {
					advanceRuntime: Effect.gen(function* () {
						advances += 1;
						if (advances === 1) {
							yield* Deferred.succeed(advanceStarted, undefined);
							yield* Deferred.await(releaseAdvance);
						}
						return 100;
					}),
					rebaseWallClock: Effect.gen(function* () {
						rebases += 1;
						if (!holdRebase) return;
						holdRebase = false;
						yield* Deferred.succeed(rebaseStarted, undefined);
						yield* Deferred.await(releaseRebase);
					}),
					subscribePerformanceFn: () => () => undefined,
				}),
				Effect.provide(
					GameRuntimeLayerFx({
						config: prepareGameConfigFn(createTickFailureTestConfig()),
					}),
				),
			);
		}),
	);
});
