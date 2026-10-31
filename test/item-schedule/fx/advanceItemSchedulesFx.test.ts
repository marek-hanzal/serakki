import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import * as ItemLineSelector from "~/item-definition/fx/selectItemLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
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
				...constantConditions,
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

it("freezes a sleeping schedule without replacing the canonical Runtime", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("paused", "clock", 0);
			yield* spawnFx("passive", "permit", 1);
			const initial = yield* readRuntimeFx();
			const runtime = {
				...initial,
				items: initial.items.map((item) =>
					item.id === "paused"
						? {
								...item,
								location: {
									scope: "stack" as const,
									ownerItemId: "passive",
								},
							}
						: item,
				),
			};
			const advanced = yield* advanceItemSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			expect(advanced.runtime).toBe(runtime);
			expect(advanced.facts).toEqual([]);
		}).pipe(
			useGameFx({
				config: createClockConfig({
					production: undefined,
					lines: [],
					interval: undefined,
					lifetime: {
						durationMs: 1000,
						lines: [],
					},
				}),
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
					lineUid: "remove",
					weight: 1,
				},
			],
		},
		lines: [
			createLine({
				uid: "remove",
				outcome: [
					{
						...constantOutcomeConditions,
						weight: 1,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "remove",
										...constantOutcomeConditions,
									},
								],
							},
						],
					},
				],
			}),
		],
	});
	Effect.runSync(
		Effect.gen(function* () {
			// Deliberately not ID order: source time is observed at the owner's ordered pulse.
			yield* spawnFx("m-clock", "clock", 0);
			yield* spawnFx("zz-tail", "result", 2);
			yield* spawnFx(sourceId, "permit", 1);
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

it("never mutates a Runtime snapshot already passed to an earlier pulse reader", () => {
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
				yield* spawnFx("first", "clock", 0);
				yield* spawnFx("second", "clock", 1);
				const runtime = yield* readRuntimeFx();
				const advanced = yield* advanceItemSchedulesFx({
					stepStart: runtime,
					runtime,
				});
				expect(reads).toHaveLength(2);
				expect(reads[1].expected.items[0].schedule?.remainingDurationMs).toBe(900);
				expect(reads[1].expected.items[1].schedule?.remainingDurationMs).toBe(900);
				for (const read of reads) expect(read.actual).toEqual(read.expected);
				for (const item of advanced.runtime.items)
					expect(item.schedule?.remainingDurationMs).toBe(900);
				expect(advanced.runtime.jobQueue).toEqual([]);
			}).pipe(
				useGameFx({
					config: createClockConfig({
						production: undefined,
						lines: [
							createLine({
								uid: "pulse",
							}),
						],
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
							durationMs: 1000,
							lines: [],
						},
					}),
				}),
			),
		);
	} finally {
		spy.mockRestore();
	}
});
