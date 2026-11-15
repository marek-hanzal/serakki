import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { useGameFx } from "~test/support/useGameFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

describe("Clock schedule boundaries", () => {
	it("keeps elapsed timers independent of paused Production conditions", () => {
		const config = createClockConfig({
			interval: [
				{
					uid: U.interval,
					intervalMs: 250,
					type: "sequence",
					outcome: [],
				},
				{
					uid: U.phase,
					intervalMs: 1000,
					type: "sequence",
					outcome: [],
				},
			],
			production: {
				lines: [
					{
						...createLine({
							uid: U.line,
						}),
						uid: U.line,
						runWhile: U.permitCondition,
						runtimeMs: 600,
						ui: "default",
					},
				],
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const ownerItemId = (yield* spawnClockItemFx()).id;
				const permit = yield* spawnClockItemFx(U.permit, 5);
				yield* startLineFx({
					ownerItemId,
					productionUid: U.line,
				});
				const running = yield* tickClockFx(300);
				yield* removeRuntimeItemForTestFx({
					itemId: permit.id,
					revision: permit.revision,
				});
				const paused = yield* tickClockFx(300);
				yield* spawnClockItemFx(U.permit, 5);
				return {
					ownerItemId,
					running,
					paused,
					resumed: yield* tickClockFx(100),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(
			result.running.items.find((item) => item.id === result.ownerItemId)?.schedule,
		).toMatchObject({
			[U.interval]: {
				remainingMs: 200,
			},
			[U.phase]: {
				remainingMs: 700,
			},
		});
		expect(result.running.jobs[0].remainingMs).toBe(300);
		expect(
			result.paused.items.find((item) => item.id === result.ownerItemId)?.schedule,
		).toMatchObject({
			[U.interval]: {
				remainingMs: 150,
			},
			[U.phase]: {
				remainingMs: 400,
			},
		});
		expect(result.paused.jobs[0].remainingMs).toBe(300);
		expect(
			result.resumed.items.find((item) => item.id === result.ownerItemId)?.schedule,
		).toMatchObject({
			[U.interval]: {
				remainingMs: 50,
			},
			[U.phase]: {
				remainingMs: 300,
			},
		});
		expect(result.resumed.jobs[0].remainingMs).toBe(200);
	});

	it("consumes rejected pulses and applies a later eligible pulse without queued work", () => {
		const sequence: OutcomeSequenceSchema.Type = {
			type: "sequence",
			outcome: [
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
		};
		const available = U.permitCondition;
		const config = createClockConfig({
			production: undefined,
			interval: [
				{
					uid: U.interval,
					...sequence,
					intervalMs: 250,
					available,
				},
				{
					uid: U.phase,
					intervalMs: 1000,
					type: "sequence",
					outcome: [],
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const ownerItemId = (yield* spawnClockItemFx()).id;
				const rejected = yield* tickClockFx(300);
				yield* spawnClockItemFx(U.permit, 5);
				return {
					ownerItemId,
					rejected,
					admitted: yield* tickClockFx(200),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(
			result.rejected.items.find((item) => item.id === result.ownerItemId)?.schedule,
		).toMatchObject({
			[U.phase]: {
				remainingMs: 700,
			},
			[U.interval]: {
				remainingMs: 200,
			},
		});
		expect(result.rejected.items.some((item) => item.item.uid === U.result)).toBe(false);
		expect(
			result.admitted.items.find((item) => item.id === result.ownerItemId)?.schedule,
		).toMatchObject({
			[U.phase]: {
				remainingMs: 500,
			},
			[U.interval]: {
				remainingMs: 250,
			},
		});
		expect(result.admitted.items.filter((item) => item.item.uid === U.result)).toHaveLength(1);
		for (const runtime of [
			result.rejected,
			result.admitted,
		]) {
			expect(runtime.jobs).toEqual([]);
		}
	});
});

// Timer UIDs retain phases; each authored order replays from the same complete checkpoint.
it("restores UID-stable phases and replays each authored order on the shared stream without per-Interval seed invariance", () => {
	const timerFn = (
		uid: number,
		counterUid: number,
		chanceUid: number,
		intervalMs: number,
	): IntervalSchema.Type => ({
		uid,
		intervalMs,
		type: "roll",
		roll: [
			{
				chance: 1,
				outcome: [
					{
						type: "counter",
						counterUid,
						delta: 1,
					},
				],
			},
			{
				chance: 0.5,
				outcome: [
					{
						type: "counter",
						counterUid: chanceUid,
						delta: 1,
					},
				],
			},
		],
	});
	const config = createClockConfig(
		{
			production: undefined,
			counters: [
				U.fastCounter,
				U.fastChance,
				U.slowCounter,
				U.slowChance,
			].map((uid) => ({
				uid,

				initial: 0,
				min: 0,
				max: 100,
			})),
			interval: [
				timerFn(U.fast, U.fastCounter, U.fastChance, 200),
				timerFn(U.slow, U.slowCounter, U.slowChance, 300),
			],
		},
		[
			{
				uid: U.fastCounter,
				title: "fast",
			},
			{
				uid: U.fastChance,
				title: "fast:chance",
			},
			{
				uid: U.slowCounter,
				title: "slow",
			},
			{
				uid: U.slowChance,
				title: "slow:chance",
			},
		],
	);
	const checkpoint = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnClockItemFx();
			const runtime = yield* tickClockFx(500);
			expect(runtime.items[0].schedule).toEqual({
				[U.fast]: {
					remainingMs: 100,
				},
				[U.slow]: {
					remainingMs: 100,
				},
			});
			expect(runtime.items[0].counters?.[U.fastCounter]?.value).toBe(2);
			expect(runtime.items[0].counters?.[U.slowCounter]?.value).toBe(1);
			return CheckpointSchema.parse(
				JSON.parse(JSON.stringify(yield* (yield* RuntimeStoreFx).readCheckpoint)),
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const resumeFn = (reversed: boolean) =>
		Effect.runSync(
			Effect.gen(function* () {
				const restored = yield* readRuntimeFx();
				expect(restored.items[0].schedule).toEqual(checkpoint.state.items[0].schedule);
				const first = yield* tickClockFx(100);
				expect(first.items[0].schedule).toEqual({
					[U.fast]: {
						remainingMs: 200,
					},
					[U.slow]: {
						remainingMs: 300,
					},
				});
				expect(first.items[0].counters?.[U.fastCounter]?.value).toBe(3);
				expect(first.items[0].counters?.[U.slowCounter]?.value).toBe(2);
				const runtime = yield* tickClockFx(1200);
				return {
					runtime,
					checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config: {
						...config,
						items: {
							...config.items,
							[U.clock]: {
								...config.items[U.clock],
								interval: reversed
									? [
											...config.items[U.clock].interval!,
										].reverse()
									: config.items[U.clock].interval,
							},
						},
					},
					checkpoint,
				}),
			),
		);
	const original = resumeFn(false);
	const reordered = resumeFn(true);
	expect(reordered.runtime.items[0].schedule).toEqual(original.runtime.items[0].schedule);
	expect(reordered.runtime.items[0].counters?.[U.fastCounter]).toEqual(
		original.runtime.items[0].counters?.[U.fastCounter],
	);
	expect(reordered.runtime.items[0].counters?.[U.slowCounter]).toEqual(
		original.runtime.items[0].counters?.[U.slowCounter],
	);
	// Both variants execute the same pulse counts and unconditional Chance draws in this fixture.
	expect(reordered.checkpoint.random).toEqual(original.checkpoint.random);
	expect(resumeFn(false)).toEqual(original);
	expect(resumeFn(true)).toEqual(reordered);
});
