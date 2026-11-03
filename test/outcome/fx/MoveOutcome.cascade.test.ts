import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Deferred, Effect, Fiber, Random } from "effect";
import { expect, it } from "vitest";
import { createCascadeConfig, setupFx, applyFx, move } from "./MoveOutcome.cascade.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { InteractionRuntimeFx } from "~/item-apply-receive/context/InteractionRuntimeFx";

it("caps sibling Production cascades in one Tick, finishes non-Move outcomes and admits later work with a fresh budget", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* setupFx;
			const store = yield* CommittedTransitionsFx;
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "wander",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* store.read;
			yield* assertRuntimeFx({
				runtime: first.runtime,
			});
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "wander",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const second = yield* store.read;
			yield* assertRuntimeFx({
				runtime: second.runtime,
			});
			return {
				first,
				second,
			};
		}).pipe(
			useGameFx({
				config: createCascadeConfig(),
			}),
			Random.withSeed("bounded-cascade"),
			Effect.timeout(5000),
		),
	);
	// The contract is a total allowance, not a wall-time timeout or a live-item cap.
	expect(result.first.events.filter((event) => event.type === "item:interacted")).toHaveLength(
		128,
	);
	expect(result.first.runtime.items).toHaveLength(2);
	expect(result.first.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
	);
	expect(
		result.first.runtime.items.find((item) => item.id === "moving")?.interactionSequence,
	).toBe(128);
	expect(
		result.second.runtime.items.find((item) => item.id === "moving")?.interactionSequence,
	).toBe(256);
	expect(result.second.runtime.jobs).toEqual([]);
	expect(result.second.runtime.jobQueue).toEqual([]);
});

it("shares one allowance across sibling nested Moves instead of bounding only recursion depth", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* setupFx;
			yield* applyFx();
			const transition = yield* (yield* CommittedTransitionsFx).read;
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			return transition;
		}).pipe(
			useGameFx({
				config: createCascadeConfig(2),
			}),
			Random.withSeed("branching-cascade"),
			Effect.timeout(5000),
		),
	);
	expect(result.events.filter((event) => event.type === "item:interacted")).toHaveLength(128);
	expect(result.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
	);
	expect(result.runtime.items).toHaveLength(2);
});

it("retains the identity-pair guard for ordinary repeated contact", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			yield* applyFx();
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config: createCascadeConfig(2, false),
			}),
		),
	);
	expect(result.events.filter((event) => event.type === "item:interacted")).toHaveLength(1);
});

it("rolls back a rejected cascade and restores its invocation-local allowance for retry", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* setupFx;
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const rejection = yield* applyFx([
				move,
				{
					subject: "item" as const,
					type: "item",
					itemUid: "output",
					quantity: {
						min: 2,
						max: 2,
					},
					placement: "drop",
					...constantOutcomeConditions,
				},
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
			yield* applyFx();
			return {
				rejection,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config: createCascadeConfig(),
			}),
			Random.withSeed("retry-cascade"),
			Effect.timeout(5000),
		),
	);
	expect(result.rejection).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "PlacementUnavailableError",
		},
	});
	expect(
		result.after.runtime.items.find((item) => item.id === "moving")?.interactionSequence,
	).toBe(128);
});

it("discards a cancelled draft and its partially consumed allowance without leaking either to the next command", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* setupFx;
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const interaction = yield* InteractionRuntimeFx;
			const entered = yield* Deferred.make<void>();
			const resume = yield* Deferred.make<void>();
			let attempts = 0;
			const blocked = yield* applyFx().pipe(
				Effect.provideService(InteractionRuntimeFx, {
					applyFx: (props) =>
						Effect.gen(function* () {
							attempts += 1;
							if (attempts === 3) {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(resume);
							}
							return yield* interaction.applyFx(props);
						}),
				}),
				Effect.forkChild,
			);
			yield* Deferred.await(entered);
			expect(yield* store.read).toBe(before);
			yield* Fiber.interrupt(blocked);
			expect(yield* store.read).toBe(before);
			yield* applyFx();
			return yield* store.read;
		}).pipe(
			useGameFx({
				config: createCascadeConfig(),
			}),
			Random.withSeed("cancel-cascade"),
			Effect.timeout(5000),
		),
	);
	expect(result.runtime.items.find((item) => item.id === "moving")?.interactionSequence).toBe(
		128,
	);
});
