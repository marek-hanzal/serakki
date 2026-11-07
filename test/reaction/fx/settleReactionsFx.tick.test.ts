import {
	createTickReactionConfigFn,
	createReactionConfigFn,
} from "./settleReactionsFx.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { RuntimeValidationFx } from "~/game-runtime/context/RuntimeValidationFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { locationFn, valueFn } from "./settleReactionsFx.test/fixture";

// This higher boundary protects phase order and a single publication, not evaluator primitive behavior.
it("closes Production and Reaction cascades in one publication without changing untouched Counters", () => {
	const config = createTickReactionConfigFn();
	Effect.runSync(
		Effect.gen(function* () {
			for (const [id, itemUid, x] of [
				[
					"z:source",
					"source",
					0,
				],
				[
					"a:target",
					"target",
					3,
				],
				[
					"observer",
					"result",
					6,
				],
			] as const)
				yield* spawnItemFx({
					id,
					itemUid,
					location: locationFn(x),
				});
			yield* enqueueDefaultLineFx({
				ownerItemId: "z:source",
			});
			const store = yield* RuntimeStoreFx;
			const before = yield* store.read;
			const work = yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect(work.attempts).toBe(3);
			const first = yield* store.read;
			expect(first.sequence).toBe(before.sequence + 1);
			expect(first.previousRuntime).toBe(before.runtime);
			expect([
				valueFn(first.runtime, "z:source"),
				valueFn(first.runtime, "a:target"),
				valueFn(first.runtime, "observer"),
			]).toEqual([
				1,
				1,
				0,
			]);
			expect(valueFn(first.runtime, "observer", "energy")).toBe(5);
			expect(
				first.runtime.items.find(({ id }) => id === "observer")?.reactions?.watch.status,
			).toBe("armed");
			const hydrated = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: first.runtime,
				}),
			});
			const resumed = yield* replayRuntimeStepsFx({
				runtime: hydrated,
				elapsedMs: 100,
			});
			expect(first.runtime.jobs).toEqual([]);
			expect(
				first.events.filter((event) => event.type === "counter:changed").length,
			).toBeGreaterThanOrEqual(4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const second = yield* store.read;
			expect(valueFn(second.runtime, "observer")).toBe(0);
			expect(valueFn(second.runtime, "observer", "energy")).toBe(5);
			expect(
				fromRuntimeFn({
					runtime: resumed.runtime,
				}),
			).toEqual(
				fromRuntimeFn({
					runtime: second.runtime,
				}),
			);
			const grouped = yield* replayRuntimeStepsFx({
				runtime: before.runtime,
				elapsedMs: 200,
			});
			expect(
				fromRuntimeFn({
					runtime: grouped.runtime,
				}),
			).toEqual(
				fromRuntimeFn({
					runtime: second.runtime,
				}),
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("rolls back Reaction output, observations and unlocks when final commit validation rejects", () => {
	const config = createReactionConfigFn();
	config.items.source.reactions = config.items.source.reactions?.map((reaction) => ({
		...reaction,
		conditionUid: "condition:daytime",
	}));
	config.start.time = 599.975;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "source",
				location: locationFn(0),
			});
			yield* modifyRuntimeFx((runtime) =>
				applyLockOutcomeFx({
					runtime,
					outcome: {
						type: "lock",
						pool: {
							source: {
								type: "reaction",
								uid: "watch",
							},
							owner: {
								type: "item",
								itemId: "owner",
								itemUid: "source",
							},
						},
						lineUid: "react",
						unlockConditionUid: "condition:daytime",
					},
				}).pipe(
					Effect.map(
						(locked) =>
							[
								undefined,
								locked,
							] as const,
					),
				),
			);
			const store = yield* RuntimeStoreFx;
			const before = yield* store.read;
			expect(Object.values(before.runtime.items[0]?.lineSelectionLocks ?? {})).toEqual([
				{
					lineUid: "react",
					unlockConditionUid: "condition:daytime",
				},
			]);
			const validation = yield* RuntimeValidationFx;
			const rejected = yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			}).pipe(
				Effect.provideService(RuntimeValidationFx, {
					checkFx: (props) =>
						Effect.gen(function* () {
							expect(valueFn(props.runtime, "owner")).toBe(1);
							expect(props.runtime.items[0]?.lineSelectionLocks).toBeUndefined();
							expect(props.runtime.items[0]?.reactions?.watch.status).toBe("fired");
							const result = yield* validation.checkFx(props);
							return {
								...result,
								issues: [
									...result.issues,
									{
										type: "item:counter" as const,
										itemId: "owner",
										counterUid: "energy",
										reason: "invalid" as const,
									},
								],
							};
						}),
				}),
				Effect.result,
			);
			expect(rejected).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "RuntimeInvalidError",
				},
			});
			expect(yield* store.read).toBe(before);
			expect(valueFn(before.runtime, "owner")).toBe(0);
			expect(before.runtime.items[0]?.reactions?.watch).toEqual({
				status: "armed",
				sequence: 0,
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
