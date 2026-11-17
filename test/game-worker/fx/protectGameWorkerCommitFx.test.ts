import { Cause, Deferred, Effect, Fiber, Exit } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { protectGameWorkerCommitFx } from "~/game-worker/fx/protectGameWorkerCommitFx";

describe("Worker protected commit admission", () => {
	it.effect("assigns the admitted canonical draft before delivering interruption", () => {
		return Effect.gen(function* () {
			yield* startFx();
			const store = yield* RuntimeStoreFx;
			const before = store.readUnsafeFn();
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const writer = yield* Effect.forkChild(
				protectGameWorkerCommitFx(
					modifyRuntimeFx((runtime) =>
						Deferred.succeed(entered, undefined).pipe(
							Effect.andThen(Deferred.await(release)),
							Effect.as([
								undefined,
								{
									...runtime,
									entrySeen: true,
								},
							] as const),
						),
					),
					() => true,
				),
			);
			yield* Deferred.await(entered);
			const interrupting = yield* Effect.forkChild(Fiber.interrupt(writer));
			yield* Effect.yieldNow;
			expect(yield* store.read).toBe(before);
			yield* Deferred.succeed(release, undefined);
			yield* Fiber.join(interrupting);
			const exit = yield* Fiber.await(writer);
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			expect(store.readUnsafeFn().runtime.entrySeen).toBe(true);
			expect(store.readUnsafeFn().sequence).toBe(before.sequence + 1);
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(createJobTestConfig()),
				}),
			),
		);
	});
	it.effect(
		"checks cancellation under the canonical lock, before any candidate update can run",
		() => {
			return Effect.gen(function* () {
				const store = yield* RuntimeStoreFx;
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				const holding = yield* Effect.forkChild(
					store.modifyEffectFx((transition) =>
						Deferred.succeed(entered, undefined).pipe(
							Effect.andThen(Deferred.await(release)),
							Effect.as([
								undefined,
								transition,
							] as const),
						),
					),
				);
				yield* Deferred.await(entered);
				let cancelled = false;
				let protectedCalls = 0;
				let updates = 0;
				const waiting = yield* Effect.forkChild(
					protectGameWorkerCommitFx(
						modifyRuntimeFx((runtime) =>
							Effect.sync(() => {
								updates += 1;
								return [
									undefined,
									{
										...runtime,
										entrySeen: true,
									},
								] as const;
							}),
						),
						() => {
							protectedCalls += 1;
							return !cancelled;
						},
					),
				);
				yield* Effect.yieldNow;
				expect(protectedCalls).toBe(0);
				cancelled = true;
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(holding);
				expect(Exit.isFailure(yield* Fiber.await(waiting))).toBe(true);
				expect(protectedCalls).toBe(1);
				expect(updates).toBe(0);
				expect((yield* store.read).sequence).toBe(0);
			}).pipe(
				Effect.provide(
					GameRuntimeLayerFx({
						config: prepareGameConfigFn(createJobTestConfig()),
					}),
				),
			);
		},
	);
});
