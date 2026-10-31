import { Effect } from "effect";
import { expect, it } from "vitest";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

it("fires Lifetime once while its surviving owner keeps producing and pulsing through save/load", () => {
	const config = createClockConfig({
		lines: [
			createLine({
				uid: "work",
			}),
			createLine({
				uid: "pulse",
			}),
			createLine({
				uid: "expiry",
				outcome: createOutput([
					{
						itemUid: "expired",
					},
				]),
			}),
		],
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "work",
					lineUid: "work",
					runtimeMs: 300,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		},
		interval: {
			intervalMs: 100,
			lines: [
				{
					lineUid: "pulse",
					weight: 1,
				},
			],
		},
		lifetime: {
			durationMs: 100,
			lines: [
				{
					lineUid: "expiry",
					weight: 1,
				},
			],
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnClockItemFx();
			yield* enqueueLineFx({
				ownerItemId: "runtime:clock",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			const fired = yield* tickClockFx(100);
			const finished = yield* tickClockFx(200);
			yield* enqueueLineFx({
				ownerItemId: "runtime:clock",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			const restarted = yield* tickClockFx(100);
			const restored = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: restarted,
				}),
			});
			const resumed = yield* replayRuntimeStepsFx({
				runtime: restored,
				elapsedMs: 300,
			});
			return {
				fired,
				finished,
				restarted,
				resumed: resumed.runtime,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.fired.jobs).toMatchObject([
		{
			lineUid: "work",
			remainingMs: 200,
		},
	]);
	expect(result.finished.jobs).toEqual([]);
	expect(result.restarted.jobs).toMatchObject([
		{
			lineUid: "work",
			remainingMs: 200,
		},
	]);
	for (const runtime of Object.values(result)) {
		expect(
			runtime.items.find((item) => item.id === "runtime:clock")?.schedule
				?.remainingDurationMs,
		).toBe(0);
		expect(runtime.items.filter((item) => item.item.uid === "expired")).toHaveLength(1);
		expect(runtime.jobQueue).toEqual([]);
	}
	expect(
		result.resumed.items.find((item) => item.id === "runtime:clock")?.schedule?.pulseSequence,
	).toBe(7);
	expect(result.resumed.jobs).toEqual([]);
});

it("consumes blocked timer stimuli without spending Units, queuing work or retrying a fired Lifetime", () => {
	const config = createClockConfig({
		production: undefined,
		units: {
			amount: 1,
			lines: [],
		},
		lines: [
			createLine({
				uid: "attempt",
				input: [
					{
						type: "units",
						query: {
							distance: "self",
							selector: {
								type: "item",
								itemUid: "clock",
							},
						},
						units: {
							from: "self",
							cost: 1,
						},
					},
				],
				outcome: createOutput([
					{
						itemUid: "result",
					},
				]),
			}),
		],
		interval: {
			intervalMs: 100,
			lines: [
				{
					lineUid: "attempt",
					weight: 1,
				},
			],
		},
		lifetime: {
			durationMs: 100,
			lines: [
				{
					lineUid: "attempt",
					weight: 1,
				},
			],
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const clock = yield* spawnClockItemFx();
			for (let y = 0; y < 2; y++)
				for (let x = 0; x < 6; x++) {
					if (x === 0 && y === 0) continue;
					yield* spawnItemFx({
						id: `blocker:${x}:${y}`,
						itemUid: "permit",
						location: {
							scope: "board",
							space: clock.location.space,
							position: {
								x,
								y,
							},
						},
					});
				}
			const blocked = yield* tickClockFx(100);
			const blocker = blocked.items.find((item) => item.item.uid === "permit")!;
			yield* removeRuntimeItemForTestFx({
				itemId: blocker.id,
				revision: blocker.revision,
			});
			const succeeded = yield* tickClockFx(100);
			const later = yield* tickClockFx(200);
			return {
				blocked,
				succeeded,
				later,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const owner = result.blocked.items.find((item) => item.id === "runtime:clock")!;
	expect(readItemRemainingUnitsFn(owner)).toBe(1);
	expect(owner.schedule).toMatchObject({
		remainingDurationMs: 0,
		pulseSequence: 1,
		remainingIntervalMs: 100,
	});
	expect(result.blocked.items.some((item) => item.item.uid === "result")).toBe(false);
	for (const runtime of [
		result.succeeded,
		result.later,
	]) {
		expect(runtime.items.find((item) => item.id === "runtime:clock")?.remainingUnits).toBe(0);
		expect(runtime.items.filter((item) => item.item.uid === "result")).toHaveLength(1);
	}
	for (const runtime of Object.values(result)) {
		expect(runtime.jobs).toEqual([]);
		expect(runtime.jobQueue).toEqual([]);
	}
});
