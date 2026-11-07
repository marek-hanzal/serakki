import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

it("does not age a Clock created by a job completion until the next simulation boundary", () => {
	const config = createClockConfig({
		production: {
			maxQueueSize: 1,
			defaultLineUid: "a",
			lines: [
				{
					...createLine({
						uid: "a",
						outcome: createOutput([
							{
								itemUid: "clock",
							},
						]),
					}),
					uid: "a",
					runtimeMs: 100,
					ui: "default",
				},
			],
		},
		interval: [
			{
				uid: "interval",
				intervalMs: 1000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const original = yield* spawnClockItemFx();
			yield* enqueueDefaultLineFx({
				ownerItemId: original.id,
			});
			return yield* tickClockFx(200);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.items).toHaveLength(2);
	expect(
		result.items.find((item) => item.id === "runtime:clock")?.schedule?.interval.remainingMs,
	).toBe(800);
	expect(
		result.items.find((item) => item.id !== "runtime:clock")?.schedule?.interval.remainingMs,
	).toBe(1000);
});

it("runs a manually chosen line ahead of the next pulse without shifting cadence", () => {
	const config = createClockConfig({
		production: {
			maxQueueSize: 2,
			lines: [
				{
					...createLine({
						uid: "manual",
					}),
					uid: "manual",
					runtimeMs: 700,
					ui: "default",
				},
			],
		},
		interval: [
			{
				uid: "interval",
				intervalMs: 500,
				...(createLine({
					uid: "automatic",
				}).outcome ?? {
					type: "sequence",
					outcome: [],
				}),
			},
			{
				uid: "phase",
				intervalMs: 2000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnClockItemFx();
			const before = yield* tickClockFx(100);
			yield* enqueueLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "manual",
				}),
			});
			const admitted = yield* readRuntimeFx();
			const pulse = yield* tickClockFx(400);
			const drained = yield* tickClockFx(400);
			yield* enqueueLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "manual",
				}),
			});
			const manualWhilePaused = yield* tickClockFx(100);
			return {
				before,
				admitted,
				pulse,
				drained,
				manualWhilePaused,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.admitted.items[0].schedule).toEqual(result.before.items[0].schedule);
	expect(result.admitted.jobQueue.map((request) => request.executionUid)).toEqual([
		readItemLineUseUidFn({
			type: "production",
			uid: "manual",
		}),
	]);
	expect(result.pulse.jobs).toMatchObject([
		{
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "manual",
			}),
			remainingMs: 400,
		},
	]);
	expect(result.pulse.jobQueue).toEqual([]);
	expect(result.pulse.items[0].schedule?.interval.pulseSequence).toBe(1);
	expect(result.pulse.items[0].schedule).toMatchObject({
		interval: {
			remainingMs: 500,
		},
		phase: {
			remainingMs: 1500,
		},
	});
	expect(result.drained.jobs).toHaveLength(0);
	expect(result.drained.jobQueue).toHaveLength(0);
	expect(result.drained.items[0].schedule).toMatchObject({
		interval: {
			remainingMs: 100,
		},
		phase: {
			remainingMs: 1100,
		},
	});
	expect(result.manualWhilePaused.jobs).toMatchObject([
		{
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "manual",
			}),
			remainingMs: 700,
		},
	]);
	expect(result.manualWhilePaused.items[0].schedule).toMatchObject({
		interval: {
			remainingMs: 500,
		},
		phase: {
			remainingMs: 1000,
		},
	});
});
