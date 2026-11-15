import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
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
		available: U.self,
		expectedExpiries: 1,
	},
	{
		available: U.notSelf,
		expectedExpiries: 0,
	},
])("repeats a direct interval under $available", ({ available, expectedExpiries }) => {
	const config = createClockConfig({
		production: {
			lines: [
				{
					...createLine({
						uid: U.work,
					}),
					uid: U.work,
					runtimeMs: 300,
					ui: "default",
				},
			],
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				...(createLine({
					uid: U.pulse,
				}).outcome ?? {
					type: "sequence",
					outcome: [],
				}),
			},
			{
				uid: U.phase,
				type: "sequence",
				intervalMs: 100,
				available,
				outcome: [
					{
						type: "item",
						subject: "item",
						itemUid: U.expired,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
		],
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnClockItemFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.work,
			});
			const fired = yield* tickClockFx(100);
			const finished = yield* tickClockFx(300);
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.work,
			});
			const restarted = yield* tickClockFx(100);
			const store = yield* RuntimeStoreFx;
			const checkpoint = CheckpointSchema.parse(
				JSON.parse(JSON.stringify(yield* store.readCheckpoint)),
			);
			const restored = yield* fromStateFx({
				state: checkpoint.state,
			});
			expect(yield* store.readCheckpoint).toEqual(checkpoint);
			const resumed = yield* replayRuntimeStepsFx({
				runtime: restored,
				elapsedMs: 300,
			});
			return {
				owner,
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
			productionUid: U.work,
			remainingMs: 200,
		},
	]);
	expect(result.finished.jobs).toEqual([]);
	expect(result.restarted.jobs).toMatchObject([
		{
			productionUid: U.work,
			remainingMs: 200,
		},
	]);
	for (const [runtime, pulses] of [
		[
			result.fired,
			1,
		],
		[
			result.finished,
			4,
		],
		[
			result.restarted,
			5,
		],
		[
			result.resumed,
			8,
		],
	] as const) {
		expect(
			runtime.items.find((item) => item.id === result.owner.id)?.schedule?.[U.phase]
				.remainingMs,
		).toBe(100);
		expect(runtime.items.filter((item) => item.item.uid === U.expired)).toHaveLength(
			expectedExpiries * pulses,
		);
	}
	expect(result.resumed.time).toBe(720.3);
	expect(result.resumed.jobs).toEqual([]);
});

it("retries blocked intervals at the next period without queuing work", () => {
	const config = createClockConfig({
		production: undefined,
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				...createOutput([
					{
						itemUid: U.result,
					},
				]),
				available: U.notSelf,
			},
			{
				uid: U.phase,
				type: "sequence",
				intervalMs: 100,
				outcome: [
					{
						type: "time",
						time: 0,
					},
					{
						type: "item",
						subject: "item",
						itemUid: U.result,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
		],
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const clock = yield* spawnClockItemFx();
			for (let y = 0; y < 2; y++)
				for (let x = 0; x < 6; x++) {
					if (x === 0 && y === 0) continue;
					yield* spawnItemFx({
						itemUid: U.permit,
						spaceUid: U.initial,
						position: {
							x,
							y,
						},
					});
				}
			const blocked = yield* tickClockFx(100);
			const blocker = blocked.items.find((item) => item.item.uid === U.permit)!;
			yield* removeRuntimeItemForTestFx({
				itemId: blocker.id,
				revision: blocker.revision,
			});
			const succeeded = yield* tickClockFx(100);
			const later = yield* tickClockFx(200);
			return {
				clock,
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
	const owner = result.blocked.items.find((item) => item.id === result.clock.id)!;
	expect(owner.schedule).toMatchObject({
		[U.phase]: {
			remainingMs: 100,
		},
		[U.interval]: {
			remainingMs: 100,
		},
	});
	expect(result.blocked.items.some((item) => item.item.uid === U.result)).toBe(false);
	expect(result.blocked.time).toBeCloseTo(720.0375);
	expect(result.succeeded.time).toBeLessThan(1);
	expect(result.later.time).toBeCloseTo(0.075);
	for (const runtime of [
		result.succeeded,
		result.later,
	]) {
		expect(runtime.items.filter((item) => item.item.uid === U.result)).toHaveLength(1);
	}
	for (const runtime of [
		result.blocked,
		result.succeeded,
		result.later,
	]) {
		expect(runtime.jobs).toEqual([]);
	}
});
