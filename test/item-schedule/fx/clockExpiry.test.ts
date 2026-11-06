import { Effect } from "effect";
import { expect, it } from "vitest";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

it.each([
	{
		available: "condition:clock:self",
		expectedExpiries: 1,
	},
	{
		available: "condition:clock:not-self",
		expectedExpiries: 0,
	},
])("settles direct Lifetime under $available", ({ available, expectedExpiries }) => {
	const config = createClockConfig({
		production: {
			maxQueueSize: 1,
			lines: [
				{
					...createLine({
						uid: "work",
					}),
					uid: "work",
					runtimeMs: {
						base: 300,
					},
					ui: "default",
				},
			],
		},
		interval: {
			intervalMs: 100,
			lines: [
				{
					...createLine({
						uid: "pulse",
					}),
					weight: 1,
				},
			],
		},
		lifetime: {
			type: "sequence",
			durationMs: 100,
			available,
			outcome: [
				{
					type: "item",
					subject: "item",
					itemUid: "expired",
					quantity: {
						min: 1,
						max: 1,
					},
					placement: "drop",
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
			const finished = yield* tickClockFx(300);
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
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "work",
			}),
			remainingMs: 300,
		},
	]);
	expect(result.finished.jobs).toEqual([]);
	expect(result.restarted.jobs).toMatchObject([
		{
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "work",
			}),
			remainingMs: 300,
		},
	]);
	for (const runtime of Object.values(result)) {
		expect(
			runtime.items.find((item) => item.id === "runtime:clock")?.schedule
				?.remainingDurationMs,
		).toBe(0);
		expect(runtime.items.filter((item) => item.item.uid === "expired")).toHaveLength(
			expectedExpiries,
		);
		expect(runtime.jobQueue).toEqual([]);
	}
	expect(
		result.resumed.items.find((item) => item.id === "runtime:clock")?.schedule?.pulseSequence,
	).toBe(8);
	expect(result.resumed.jobs).toEqual([]);
});

it("consumes blocked timer stimuli without queuing work or retrying a fired Lifetime", () => {
	const config = createClockConfig({
		production: undefined,

		interval: {
			intervalMs: 100,
			lines: [
				{
					...createLine({
						uid: "attempt",
						input: [],
						outcome: createOutput([
							{
								itemUid: "result",
							},
						]),
					}),
					weight: 1,
				},
			],
		},
		lifetime: {
			type: "sequence",
			durationMs: 100,
			outcome: [
				{
					type: "time",
					time: 0,
				},
				{
					type: "item",
					subject: "item",
					itemUid: "result",
					quantity: {
						min: 1,
						max: 1,
					},
					placement: "drop",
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
	expect(owner.schedule).toMatchObject({
		remainingDurationMs: 0,
		pulseSequence: 1,
		remainingIntervalMs: 100,
	});
	expect(result.blocked.items.some((item) => item.item.uid === "result")).toBe(false);
	expect(result.blocked.time).toBeCloseTo(720.0375);
	for (const runtime of [
		result.succeeded,
		result.later,
	]) {
		expect(runtime.items.filter((item) => item.item.uid === "result")).toHaveLength(1);
	}
	for (const runtime of Object.values(result)) {
		expect(runtime.jobs).toEqual([]);
		expect(runtime.jobQueue).toEqual([]);
	}
});
