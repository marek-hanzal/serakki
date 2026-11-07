import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { useGameFx } from "~test/support/useGameFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

const ownerItemId = "runtime:clock";

describe("Clock schedule boundaries", () => {
	it("keeps elapsed timers independent of paused Production conditions", () => {
		const config = createClockConfig({
			interval: [
				{
					uid: "interval",
					intervalMs: 250,
					lines: [],
				},
				{
					uid: "phase",
					intervalMs: 1000,
					lines: [],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						...createLine({
							uid: "b",
						}),
						uid: "b",
						available: "condition:clock:permit",
						runtimeMs: 600,
						ui: "default",
					},
				],
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const permit = yield* spawnClockItemFx("permit", 5);
				yield* enqueueLineFx({
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "b",
					}),
				});
				const running = yield* tickClockFx(300);
				yield* removeRuntimeItemForTestFx({
					itemId: permit.id,
					revision: permit.revision,
				});
				const paused = yield* tickClockFx(300);
				yield* spawnClockItemFx("permit", 5);
				return {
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
			result.running.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			interval: {
				remainingMs: 200,
			},
			phase: {
				remainingMs: 700,
			},
		});
		expect(result.running.jobs[0].remainingMs).toBe(400);
		expect(result.paused.items.find((item) => item.id === ownerItemId)?.schedule).toMatchObject(
			{
				interval: {
					remainingMs: 150,
				},
				phase: {
					remainingMs: 400,
				},
			},
		);
		expect(result.paused.jobs[0].remainingMs).toBe(400);
		expect(
			result.resumed.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			interval: {
				remainingMs: 50,
			},
			phase: {
				remainingMs: 300,
			},
		});
		expect(result.resumed.jobs[0].remainingMs).toBe(300);
	});

	it.each([
		"lines",
		"outputs",
	] as const)(
		"consumes rejected %s pulses and applies a later eligible pulse without queued work",
		(mode) => {
			const sequence: DirectOutcomeSequenceSchema.Type = {
				type: "sequence",
				outcome: [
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
			};
			const available = "condition:clock:permit";
			const config = createClockConfig({
				production: undefined,
				interval: [
					{
						uid: "interval",
						...(mode === "outputs"
							? {
									...sequence,
									intervalMs: 250,
									available,
								}
							: {
									intervalMs: 250,
									lines: [
										{
											...createLine({
												uid: "conditional",
												outcome: sequence,
											}),
											available,
											weight: 1,
										},
									],
								}),
					},
					{
						uid: "phase",
						intervalMs: 1000,
						lines: [],
					},
				],
			});
			const result = Effect.runSync(
				Effect.gen(function* () {
					yield* spawnClockItemFx();
					const rejected = yield* tickClockFx(300);
					yield* spawnClockItemFx("permit", 5);
					return {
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
				result.rejected.items.find((item) => item.id === ownerItemId)?.schedule,
			).toMatchObject({
				phase: {
					remainingMs: 700,
					pulseSequence: 0,
				},
				interval: {
					remainingMs: 200,
					pulseSequence: 1,
				},
			});
			expect(result.rejected.items.some((item) => item.item.uid === "result")).toBe(false);
			expect(
				result.admitted.items.find((item) => item.id === ownerItemId)?.schedule,
			).toMatchObject({
				phase: {
					remainingMs: 500,
					pulseSequence: 0,
				},
				interval: {
					remainingMs: 250,
					pulseSequence: 2,
				},
			});
			expect(result.admitted.items.filter((item) => item.item.uid === "result")).toHaveLength(
				1,
			);
			for (const runtime of [
				result.rejected,
				result.admitted,
			]) {
				expect(runtime.jobs).toEqual([]);
				expect(runtime.jobQueue).toEqual([]);
			}
		},
	);
});

// Reordering authored entries must retain each exact timer's saved phase and random stream.
it("restores independent intervals by UID after reordering and preserves their pulse rolls", () => {
	const timerFn = (uid: string, intervalMs: number): IntervalSchema.Type => ({
		uid,
		intervalMs,
		type: "roll",
		roll: [
			{
				chance: 1,
				outcome: [
					{
						type: "counter",
						target: {
							type: "self",
						},
						counterUid: uid,
						delta: 1,
					},
				],
			},
			{
				chance: 0.5,
				outcome: [
					{
						type: "counter",
						target: {
							type: "self",
						},
						counterUid: `${uid}:chance`,
						delta: 1,
					},
				],
			},
		],
	});
	const config = createClockConfig({
		production: undefined,
		counters: [
			"fast",
			"fast:chance",
			"slow",
			"slow:chance",
		].map((uid) => ({
			uid,
			title: uid,
			initial: 0,
			min: 0,
			max: 100,
		})),
		interval: [
			timerFn("fast", 200),
			timerFn("slow", 300),
		],
	});
	const state = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnClockItemFx();
			const runtime = yield* tickClockFx(500);
			expect(runtime.items[0].schedule).toEqual({
				fast: {
					remainingMs: 100,
					pulseSequence: 2,
				},
				slow: {
					remainingMs: 100,
					pulseSequence: 1,
				},
			});
			return fromRuntimeFn({
				runtime,
			});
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
				expect(restored.items[0].schedule).toEqual(state.items[0].schedule);
				const first = yield* tickClockFx(100);
				expect(first.items[0].schedule).toEqual({
					fast: {
						remainingMs: 200,
						pulseSequence: 3,
					},
					slow: {
						remainingMs: 300,
						pulseSequence: 2,
					},
				});
				expect(first.items[0].counters?.fast.value).toBe(3);
				expect(first.items[0].counters?.slow.value).toBe(2);
				return yield* tickClockFx(1200);
			}).pipe(
				useGameFx({
					config: {
						...config,
						items: {
							...config.items,
							clock: {
								...config.items.clock,
								interval: reversed
									? [
											...config.items.clock.interval!,
										].reverse()
									: config.items.clock.interval,
							},
						},
					},
					state,
				}),
			),
		);
	const original = resumeFn(false);
	const reordered = resumeFn(true);
	expect(reordered.items[0].schedule).toEqual(original.items[0].schedule);
	expect(reordered.items[0].counters).toEqual(original.items[0].counters);
});
