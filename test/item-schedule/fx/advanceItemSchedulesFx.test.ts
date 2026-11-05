import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import * as ItemLineSelector from "~/item-definition/fx/selectItemLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createPulseConfigFn, spawnFx } from "./advanceItemSchedulesFx.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig } from "./clockSchedule.test/fixture";

it("ages all eligible timers without mutating the input or replacing untouched identities", () => {
	const base = createClockConfig({
		production: undefined,
		lines: [],
		interval: undefined,
		lifetime: {
			durationMs: 1000,
			lines: [],
		},
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			result: {
				...timeConditions,
				...base.items.result,
				lifetime: {
					durationMs: 1000,
					lines: [],
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("b-timer", "clock", 0);
			yield* spawnFx(
				"a-timer",
				"clock",
				0,
				readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			);
			yield* spawnFx("paused", "result", 1);
			yield* spawnFx("passive", "permit", 2);
			const initial = yield* readRuntimeFx();
			const runtime = {
				...initial,
				items: initial.items.map((item) =>
					item.id === "paused"
						? {
								...item,
								schedule: {
									remainingDurationMs: 0,
								},
							}
						: item,
				),
			};
			const original = structuredClone(runtime);
			const advanced = yield* advanceItemSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			expect(advanced.runtime).not.toBe(runtime);
			expect(advanced.runtime.items.map((item) => item.id)).toEqual(
				runtime.items.map((item) => item.id),
			);
			for (const [index, item] of advanced.runtime.items.entries()) {
				const before = runtime.items[index];
				if (item.item.uid === "clock") {
					expect(item.schedule?.remainingDurationMs).toBe(900);
					expect(item).not.toBe(before);
					expect(item.schedule).not.toBe(before.schedule);
					expect(item.item).toBe(before.item);
					expect(item.location).toBe(before.location);
					expect(item.revision).toBe(before.revision);
				} else {
					expect(item).toBe(before);
				}
			}
			expect(runtime).toEqual(original);
			expect(advanced.runtime.jobs).toBe(runtime.jobs);
			expect(advanced.runtime.jobQueue).toBe(runtime.jobQueue);
			expect(advanced.facts).toEqual([]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it.each([
	{
		sourceId: "a-source",
		emitted: 0,
	},
	{
		sourceId: "z-source",
		emitted: 1,
	},
])("a pulse observes earlier aging, not the final batch ($sourceId)", ({ sourceId, emitted }) => {
	const config = createPulseConfigFn({
		lifetime: {
			durationMs: 100,
			lines: [
				{
					line: createLine({
						uid: "remove",
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
												},
											],
										},
									],
								},
							],
						},
					}),
					weight: 1,
				},
			],
		},
		lines: [],
	});
	Effect.runSync(
		Effect.gen(function* () {
			// Removal shifts the other owners; in the later-source case, a new result
			// also restores the original array length without joining this step's cohort.
			yield* spawnFx(sourceId, "permit", 1);
			yield* spawnFx("zz-tail", "result", 2);
			yield* spawnFx("m-clock", "clock", 0);
			const runtime = yield* readRuntimeFx();
			const original = structuredClone(runtime);
			const advanced = yield* advanceItemSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			expect(advanced.runtime.jobQueue).toEqual([]);
			expect(advanced.runtime.jobs).toEqual([]);
			expect(
				advanced.runtime.items.filter((item) => item.item.uid === "result"),
			).toHaveLength(1 + emitted);
			expect(advanced.runtime.items.some((item) => item.id === sourceId)).toBe(false);
			for (const item of advanced.runtime.items)
				if (item.item.uid === "result" && item.id !== "zz-tail")
					expect(item.schedule?.remainingDurationMs).toBe(1000);
			expect(
				advanced.runtime.items.find((item) => item.id === "zz-tail")?.schedule
					?.remainingDurationMs,
			).toBe(900);
			expect(
				advanced.runtime.items.find((item) => item.id === "m-clock")?.schedule,
			).toMatchObject({
				remainingIntervalMs: 100,
				pulseSequence: 1,
			});
			expect(runtime).toEqual(original);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("keeps pinned pulse snapshots intact while a timer attempt changes cohort positions", () => {
	const reads: {
		actual: RuntimeSchema.Type;
		expected: RuntimeSchema.Type;
	}[] = [];
	const selectFx = ItemLineSelector.selectItemLineFx;
	const spy = vi.spyOn(ItemLineSelector, "selectItemLineFx").mockImplementation((props) => {
		reads.push({
			actual: props.runtime,
			expected: structuredClone(props.runtime),
		});
		return selectFx(props);
	});
	try {
		Effect.runSync(
			Effect.gen(function* () {
				// Resetting the remote Space removes an earlier slot while both local
				// owners survive with Interval and Lifetime due in the same step.
				yield* spawnFx(
					"remote-item",
					"permit",
					0,
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				);
				yield* spawnFx("first", "clock", 0);
				yield* spawnFx("second", "clock", 1);
				const runtime = yield* readRuntimeFx();
				const advanced = yield* advanceItemSchedulesFx({
					stepStart: runtime,
					runtime,
				});
				expect(spy.mock.calls.map(([props]) => `${props.item.id}:${props.type}`)).toEqual([
					"first:interval",
					"first:lifetime",
					"second:interval",
					"second:lifetime",
				]);
				expect(reads[1].expected.items.map((item) => item.id)).toEqual([
					"first",
					"second",
				]);
				expect(reads[1].expected.items[0].schedule?.remainingDurationMs).toBe(0);
				expect(reads[1].expected.items[1].schedule?.remainingDurationMs).toBe(100);
				for (const read of reads) expect(read.actual).toEqual(read.expected);
				for (const item of advanced.runtime.items)
					expect(item.schedule?.remainingDurationMs).toBe(0);
				expect(advanced.runtime.jobQueue).toEqual([]);
			}).pipe(
				useGameFx({
					config: createClockConfig({
						production: undefined,
						lines: [],
						interval: {
							intervalMs: 100,
							lines: [
								{
									line: createLine({
										uid: "pulse",
										outcome: {
											type: "roll-set",
											sets: [
												{
													type: "roll",
													weight: 1,
													roll: [
														{
															chance: 1,
															outcome: [
																{
																	type: "space-reset",
																	targetSpaceUid: "remote",
																	spaceUid: "remote",
																},
															],
														},
													],
												},
											],
										},
									}),
									weight: 1,
								},
							],
						},
						lifetime: {
							durationMs: 100,
							lines: [
								{
									line: createLine({
										uid: "pulse:lifetime:2",
										outcome: {
											type: "roll-set",
											sets: [
												{
													type: "roll",
													weight: 1,
													roll: [
														{
															chance: 1,
															outcome: [
																{
																	type: "space-reset",
																	targetSpaceUid: "remote",
																	spaceUid: "remote",
																},
															],
														},
													],
												},
											],
										},
									}),
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
	} finally {
		spy.mockRestore();
	}
});
