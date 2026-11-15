import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { startLineFx } from "~/production-job/fx/startLineFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";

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
			lines: [
				{
					...createLine({
						uid: U.a,
						outcome: createOutput([
							{
								itemUid: U.clock,
							},
						]),
					}),
					uid: U.a,
					runtimeMs: 100,
					ui: "default",
				},
			],
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 1000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const original = yield* spawnClockItemFx();
			yield* startActionLineFx({
				ownerItemId: original.id,
			});
			return {
				owner: original,
				runtime: yield* tickClockFx(100),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.items).toHaveLength(2);
	expect(
		result.runtime.items.find((item) => item.id === result.owner.id)?.schedule?.[U.interval]
			.remainingMs,
	).toBe(900);
	expect(
		result.runtime.items.find((item) => item.id !== result.owner.id)?.schedule?.[U.interval]
			.remainingMs,
	).toBe(1000);
});

it("runs a manually chosen line ahead of the next pulse without shifting cadence", () => {
	const config = createClockConfig({
		production: {
			lines: [
				{
					...createLine({
						uid: U.manual,
					}),
					uid: U.manual,
					runtimeMs: 700,
					ui: "default",
				},
			],
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 500,
				...(createLine({
					uid: U.automatic,
				}).outcome ?? {
					type: "sequence",
					outcome: [],
				}),
			},
			{
				uid: U.phase,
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
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.manual,
			});
			const admitted = yield* readRuntimeFx();
			const pulse = yield* tickClockFx(400);
			const drained = yield* tickClockFx(400);
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.manual,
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
	expect(result.admitted.jobs.map((job) => job.productionUid)).toEqual([
		U.manual,
	]);
	expect(result.pulse.jobs).toMatchObject([
		{
			productionUid: U.manual,
			remainingMs: 300,
		},
	]);

	expect(result.pulse.time).toBe(720.1875);
	expect(result.pulse.items[0].schedule).toMatchObject({
		[U.interval]: {
			remainingMs: 500,
		},
		[U.phase]: {
			remainingMs: 1500,
		},
	});
	expect(result.drained.jobs).toHaveLength(0);

	expect(result.drained.items[0].schedule).toMatchObject({
		[U.interval]: {
			remainingMs: 100,
		},
		[U.phase]: {
			remainingMs: 1100,
		},
	});
	expect(result.manualWhilePaused.jobs).toMatchObject([
		{
			productionUid: U.manual,
			remainingMs: 600,
		},
	]);
	expect(result.manualWhilePaused.items[0].schedule).toMatchObject({
		[U.interval]: {
			remainingMs: 500,
		},
		[U.phase]: {
			remainingMs: 1000,
		},
	});
});
