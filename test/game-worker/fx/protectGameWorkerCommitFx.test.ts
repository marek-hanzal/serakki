import { Cause, Deferred, Effect, Fiber, Exit } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { RuntimeStoreObservationFx } from "~/game-runtime/context/RuntimeStoreObservationFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { protectGameWorkerCommitFx } from "~/game-worker/fx/protectGameWorkerCommitFx";

describe("Worker protected commit admission", () => {
	it.effect("assigns the admitted canonical draft before delivering interruption", () => {
		let observing = false;
		let readCanonicalFn: (() => CommittedTransitionSchema.Type) | undefined;
		let observedNext: CommittedTransitionSchema.Type | undefined;
		let observedCanonical: CommittedTransitionSchema.Type | undefined;
		let committedCalls = 0;
		let failedCalls = 0;
		const observation: RuntimeStoreObservationFx.Service = {
			beginFx: () =>
				Effect.gen(function* () {
					if (!observing)
						return {
							kind: "inactive",
						} as const;
					const identityFx = yield* RuntimeIdentityFx;
					return {
						kind: "active",
						identityFx,
						committedFn: (next) => {
							committedCalls += 1;
							observedNext = next;
							observedCanonical = readCanonicalFn?.();
							throw new Error("Experimental commit observer failed");
						},
						failedFn: () => {
							failedCalls += 1;
						},
					} satisfies RuntimeStoreObservationFx.Attempt;
				}),
		};
		return Effect.gen(function* () {
			yield* startFx();
			const store = yield* RuntimeStoreFx;
			readCanonicalFn = store.readUnsafeFn;
			observing = true;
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
									simpleMode: true,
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
			expect(store.readUnsafeFn().runtime.simpleMode).toBe(true);
			expect(store.readUnsafeFn().sequence).toBe(before.sequence + 1);
			expect(committedCalls).toBe(1);
			expect(failedCalls).toBe(0);
			expect(observedNext).toBe(store.readUnsafeFn());
			expect(observedCanonical).toBe(observedNext);
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(createJobTestConfig()),
				}),
			),
			Effect.provideService(RuntimeStoreObservationFx, observation),
		);
	});
	it.effect(
		"checks cancellation under the canonical lock, before any candidate update can run",
		() => {
			const began: CommittedTransitionSchema.Type[] = [];
			let committedCalls = 0;
			let failedCalls = 0;
			const observation: RuntimeStoreObservationFx.Service = {
				beginFx: (before) =>
					Effect.gen(function* () {
						const identityFx = yield* RuntimeIdentityFx;
						began.push(before);
						return {
							kind: "active",
							identityFx,
							committedFn: () => {
								committedCalls += 1;
							},
							failedFn: () => {
								failedCalls += 1;
							},
						} satisfies RuntimeStoreObservationFx.Attempt;
					}),
			};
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
				expect(began).toHaveLength(1);
				expect(committedCalls).toBe(0);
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
										simpleMode: true,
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
				expect(began).toHaveLength(1);
				expect(committedCalls).toBe(1);
				expect(failedCalls).toBe(0);
			}).pipe(
				Effect.provide(
					GameRuntimeLayerFx({
						config: prepareGameConfigFn(createJobTestConfig()),
					}),
				),
				Effect.provideService(RuntimeStoreObservationFx, observation),
			);
		},
	);
	// The observer is a new failure callback inside the canonical boundary; existing cancellation
	// proofs do not establish that its defect preserves the primary typed Cause unchanged.
	it.effect("preserves the primary failure Cause when its observer throws", () => {
		const primary = {
			_tag: "PrimaryFailure",
		} as const;
		const primaryCause = Cause.fail(primary);
		let observedCause: Cause.Cause<unknown> | undefined;
		let committedCalls = 0;
		const observation: RuntimeStoreObservationFx.Service = {
			beginFx: () =>
				Effect.gen(function* () {
					const identityFx = yield* RuntimeIdentityFx;
					return {
						kind: "active",
						identityFx,
						committedFn: () => {
							committedCalls += 1;
						},
						failedFn: (cause) => {
							observedCause = cause;
							throw new Error("Experimental failure observer failed");
						},
					} satisfies RuntimeStoreObservationFx.Attempt;
				}),
		};
		return Effect.gen(function* () {
			const store = yield* RuntimeStoreFx;
			const before = store.readUnsafeFn();
			const exit = yield* protectGameWorkerCommitFx(
				RuntimeStoreFx.pipe(
					Effect.flatMap((currentStore) =>
						currentStore.modifyEffectFx(() => Effect.failCause(primaryCause)),
					),
				),
				() => true,
			).pipe(Effect.exit);
			expect(Exit.isFailure(exit) && exit.cause).toBe(primaryCause);
			expect(observedCause).toBe(primaryCause);
			expect(committedCalls).toBe(0);
			expect(store.readUnsafeFn()).toBe(before);
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(createJobTestConfig()),
				}),
			),
			Effect.provideService(RuntimeStoreObservationFx, observation),
		);
	});
});
