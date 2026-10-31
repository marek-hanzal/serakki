import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import * as LineTrigger from "~/line-trigger/fx/selectTriggeredLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { createPulseConfigFn, spawnFx } from "./advanceItemSchedulesFx.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig } from "./clockSchedule.test/fixture";

it("ages all eligible timers without mutating the input or replacing untouched identities", () => {
	const base = createClockConfig({lines:[],interval: undefined,lifetime:{durationMs: 1000,lines:[]}});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			result: {
				...base.items.result,
				lifetime: {durationMs: 1000,lines:[]},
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
			const runtime = yield* readRuntimeFx();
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
			expect(advanced.dispatched).toBe(false);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("returns the exact runtime when every remaining schedule is paused", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("paused", "clock", 0);
			yield* spawnFx("passive", "permit", 1);
			const runtime = yield* readRuntimeFx();
			const advanced = yield* advanceItemSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			expect(advanced.runtime).toBe(runtime);
			expect(advanced.facts).toEqual([]);
			expect(advanced.dispatched).toBe(false);
		}).pipe(
			useGameFx({
				config: createClockConfig({lines:[],interval: undefined,lifetime:{durationMs: 1000,lines:[]}}),
			}),
		),
	);
});

it.each([
	{
		sourceId: "a-source",
		queued: 0,
	},
	{
		sourceId: "z-source",
		queued: 1,
	},
])("a pulse observes earlier aging, not the final batch ($sourceId)", ({ sourceId, queued }) => {
	const config = createPulseConfigFn({
		lifetime: {durationMs: 100,lines:[]},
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
			expect(advanced.runtime.jobQueue).toHaveLength(queued);
			expect(advanced.facts).toHaveLength(queued);
			if (queued === 1) {
				expect(advanced.runtime.jobQueue[0]).toMatchObject({
					ownerItemId: "m-clock",
					executionUid:readLineExecutionUidFn({type:"production",uid:"pulse"}),
				});
				expect(advanced.facts[0]).toMatchObject({
					type: "job:queued",
					ownerItemId: "m-clock",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
				});
			}
			expect(
				advanced.runtime.items.find((item) => item.id === sourceId)?.schedule
					?.remainingDurationMs,
			).toBe(0);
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
			expect(advanced.dispatched).toBe(true);
			expect(runtime).toEqual(original);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("later pulses retain earlier accepted intent when deciding whether an owner can be material", () => {
	const config = createPulseConfigFn({lines:[createLine({uid: "source-pulse"})],production:{maxQueueSize:1,lines:[{uid:"source-pulse",lineUid:"source-pulse",runtimeMs:0,default:false,ui:"default",show:"condition:always",hide:"condition:never"}]},interval:{intervalMs: 100,lines:["source-pulse"]}});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("z-consumer", "clock", 0);
			yield* spawnFx("a-source", "permit", 1);
			const runtime = yield* readRuntimeFx();
			const advanced = yield* advanceItemSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			expect(advanced.runtime.jobQueue).toMatchObject([
				{
					ownerItemId: "a-source",
					executionUid:readLineExecutionUidFn({type:"interval",uid:"source-pulse"}),
				},
			]);
			expect(advanced.facts).toMatchObject([
				{
					type: "job:queued",
					ownerItemId: "a-source",
				},
			]);
			expect(advanced.runtime.jobs).toBe(runtime.jobs);
			for (const item of advanced.runtime.items) {
				expect(item.schedule).toMatchObject({
					remainingIntervalMs: 100,
					pulseSequence: 1,
				});
			}
			expect(runtime.jobQueue).toEqual([]);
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
	const selectFx = LineTrigger.selectTriggeredLineFx;
	const spy = vi.spyOn(LineTrigger, "selectTriggeredLineFx").mockImplementation((props) => {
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
				expect(reads[1].expected.items[1].schedule?.remainingDurationMs).toBe(1000);
				for (const read of reads) expect(read.actual).toEqual(read.expected);
				for (const item of advanced.runtime.items)
					expect(item.schedule?.remainingDurationMs).toBe(900);
				expect(advanced.runtime.jobQueue).toEqual([]);
			}).pipe(
				useGameFx({
					config: createClockConfig({lines:[],interval:{intervalMs: 100,lines:[]},lifetime:{durationMs: 1000,lines:[]}}),
				}),
			),
		);
	} finally {
		spy.mockRestore();
	}
});
