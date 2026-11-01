import {
	createTickReactionConfigFn,
	createInvalidReactionCounterConfigFn,
} from "./settleReactionsFx.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { locationFn, valueFn } from "./settleReactionsFx.test/fixture";

// This higher boundary protects phase order and a single publication, not evaluator primitive behavior.
it("closes Production and Reaction cascades in one Tick publication while final Counter clamps wait until the next step", () => {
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
					"clamper",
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
				valueFn(first.runtime, "clamper"),
			]).toEqual([
				1,
				1,
				0,
			]);
			expect(valueFn(first.runtime, "clamper", "energy")).toBe(0);
			expect(
				first.runtime.items.find(({ id }) => id === "clamper")?.reactions?.watch.status,
			).toBe("armed");
			const hydrated = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: first.runtime,
				}),
			});
			const resumed = yield* advanceRuntimeStepFx(hydrated);
			expect(first.runtime.jobs).toEqual([]);
			expect(
				first.events.filter((event) => event.type === "counter:changed").length,
			).toBeGreaterThanOrEqual(5);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const second = yield* store.read;
			expect(valueFn(second.runtime, "clamper")).toBe(1);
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

it("rolls back Reaction output and observations with the enclosing Tick when final Counter settlement rejects", () => {
	const config = createInvalidReactionCounterConfigFn();
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "source",
				location: locationFn(0),
			});
			const store = yield* RuntimeStoreFx;
			const before = yield* store.read;
			const rejected = yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			}).pipe(
				Effect.catchTag("CounterEvaluationError", () =>
					Effect.succeed("CounterEvaluationError"),
				),
			);
			expect(rejected).toBe("CounterEvaluationError");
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
