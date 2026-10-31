import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spendActionUnitValueFx } from "~/production-action/fx/spendActionUnitValueFx";
import { attemptUnitsLineFx } from "~/production-action/fx/attemptUnitsLineFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

it("keeps Lifetime and Unit Line pools separate and never replays their consumed stimuli after hydration", () => {
	const config = createClockConfig({
		production: undefined,
		interval: undefined,
		lines: [
			createLine({
				uid: "expiry",
				outcome: createOutput([
					{
						itemUid: "expired",
					},
				]),
			}),
			createLine({
				uid: "depletion",
				outcome: createOutput([
					{
						itemUid: "result",
					},
				]),
			}),
		],
		lifetime: {
			durationMs: 100,
			lines: [
				{
					lineUid: "expiry",
					weight: 1,
				},
			],
		},
		units: {
			amount: 1,
			lines: [
				{
					lineUid: "depletion",
					weight: 1,
				},
			],
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnClockItemFx();
			const fired = yield* tickClockFx(100);
			const spent = yield* spendActionUnitValueFx({
				itemId: owner.id,
				cost: 1,
				runtime: yield* readRuntimeFx(),
			});
			expect(spent.depleted).toBe(true);
			const depleted = yield* attemptUnitsLineFx({
				itemId: owner.id,
				runtime: spent.runtime,
				randomSeed: "separate-pools",
			});
			const restored = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: depleted.runtime,
				}),
			});
			const later = yield* replayRuntimeStepsFx({
				runtime: restored,
				elapsedMs: 1000,
			});
			return {
				fired,
				depleted: depleted.runtime,
				later: later.runtime,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.fired.items.filter((item) => item.item.uid === "expired")).toHaveLength(1);
	expect(result.fired.items.some((item) => item.item.uid === "result")).toBe(false);
	for (const runtime of [
		result.depleted,
		result.later,
	]) {
		expect(runtime.items.filter((item) => item.item.uid === "expired")).toHaveLength(1);
		expect(runtime.items.filter((item) => item.item.uid === "result")).toHaveLength(1);
		expect(runtime.items.find((item) => item.id === "runtime:clock")?.remainingUnits).toBe(0);
		expect(runtime.jobs).toEqual([]);
		expect(runtime.jobQueue).toEqual([]);
	}
});
