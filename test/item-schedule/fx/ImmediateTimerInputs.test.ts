import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { attemptItemTimerLineFx } from "~/item-schedule/fx/attemptItemTimerLineFx";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";

import { useGameFx } from "~test/support/useGameFx";
import { spawnClockItemFx } from "./clockSchedule.test/fixture";
import { configFn, costs } from "./ImmediateTimerInputs.test/fixture";

it.each([
	"interval",
	"lifetime",
] as const)(
	"%s pays immediate Materials and Self Counter costs while Reserve stays on the Board",
	(type) =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				yield* spawnClockItemFx("permit", 1);
				const tool = yield* spawnClockItemFx("result", 2);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const paid = yield* readRuntimeFx();
				expect(paid.items.some(({ item }) => item.uid === "permit")).toBe(false);
				expect(paid.items.find(({ id }) => id === tool.id)?.location).toEqual(
					tool.location,
				);
				expect(
					paid.items.find(({ item }) => item.uid === "clock")?.counters?.fuel.value,
				).toBe(1);
				expect(paid.items.filter(({ item }) => item.uid === "expired")).toHaveLength(1);
				expect(paid.jobs).toEqual([]);
				expect(paid.jobQueue).toEqual([]);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				expect(
					(yield* readRuntimeFx()).items.find(({ item }) => item.uid === "clock")
						?.counters?.fuel.value,
				).toBe(1);
				if (type === "lifetime") {
					yield* spawnClockItemFx("permit", 5);
					yield* advanceRuntimeElapsedFx({
						elapsedMs: 100,
					});
					expect(
						(yield* readRuntimeFx()).items.some(({ item }) => item.uid === "permit"),
					).toBe(true);
				}
			}).pipe(
				useGameFx({
					config: configFn(type),
				}),
			),
		),
);

it("filters a high-weight Line with unavailable inputs before selecting a ready sibling", () => {
	const config = configFn();
	const interval = config.items.clock.interval;
	if (interval === undefined || interval.type === "sequence")
		throw new Error("Missing timer pool");
	const pool = interval.lines;
	pool[0].weight = 999;
	pool.push({
		...createLine({
			uid: "free",
			outcome: createOutput([
				{
					itemUid: "result",
				},
			]),
		}),
		weight: 1,
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnClockItemFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.some(({ item }) => item.uid === "result")).toBe(true);
			expect(runtime.items.some(({ item }) => item.uid === "expired")).toBe(false);
			expect(
				runtime.items.find(({ item }) => item.uid === "clock")?.counters?.fuel.value,
			).toBe(2);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("rolls back timer payment and a new Lock when its selected output blocks", () => {
	const config = configFn();
	const line = readTimerLinesFn(config.items.clock, "interval")?.[0];
	if (line === undefined) throw new Error("Missing timer Line");
	line.outcome = createOutput(
		Array.from(
			{
				length: 13,
			},
			() => ({
				itemUid: "expired",
			}),
		),
	);
	readOutcomeRollsFn(readOutcomeSetsFn(line.outcome)[0])[0].outcome.unshift({
		type: "lock",
		unlock: "condition:nighttime",
	});
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnClockItemFx();
			yield* spawnClockItemFx("permit", 1);
			yield* spawnClockItemFx("result", 2);
			const before = yield* readRuntimeFx();
			const attempted = yield* attemptItemTimerLineFx({
				item: owner,
				type: "interval",
				origin: owner.location,
				runtime: before,
				randomSeed: "blocked-paid-pulse",
			});
			expect(attempted.runtime).toBe(before);
			expect(attempted.facts).toEqual([]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("pays input-only timer Lines even when they have no Outcomes", () => {
	const config = configFn();
	const line = readTimerLinesFn(config.items.clock, "interval")?.[0];
	if (line === undefined) throw new Error("Missing timer Line");
	delete line.outcome;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnClockItemFx();
			yield* spawnClockItemFx("permit", 1);
			yield* spawnClockItemFx("result", 2);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.some(({ item }) => item.uid === "permit")).toBe(false);
			expect(
				runtime.items.find(({ item }) => item.uid === "clock")?.counters?.fuel.value,
			).toBe(1);
			expect(runtime.items.some(({ item }) => item.uid === "expired")).toBe(false);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("uses the holder's physical origin for held Lifetime Materials and the held Item for Self costs", () => {
	const config = configFn("lifetime");
	readTimerLinesFn(config.items.clock, "lifetime")![0].input = [
		costs[0],
		costs[2],
	];
	config.items.result = {
		...config.items.result,
		counters: [
			{
				uid: "fuel",
				title: "Holder fuel",
				initial: 5,
				min: {
					base: 0,
				},
				max: {
					base: 5,
				},
			},
		],

		production: {
			maxQueueSize: 1,
			lines: [
				{
					...createLine({
						uid: "store",
						input: [
							{
								type: "materials",
								mode: "consume",
								query: {
									selector: {
										type: "item",
										itemUid: "clock",
									},
									distance: "far",
								},
								quantity: 1,
							},
						],
					}),
					uid: "store",
					runtimeMs: {
						base: 1000,
					},
					ui: "default",
				},
			],
		},
	};
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnClockItemFx();
			const holder = yield* spawnClockItemFx("result", 3);
			yield* spawnClockItemFx("permit", 4);
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === owner.id
								? {
										...item,
										location: {
											scope: "input" as const,
											ownerItemId: holder.id,
											executionUid: readItemLineUseUidFn({
												type: "production",
												uid: "store",
											}),
											inputIndex: 0,
										},
									}
								: item,
						),
					},
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.some(({ item }) => item.uid === "permit")).toBe(false);
			expect(runtime.items.find(({ id }) => id === owner.id)?.counters?.fuel.value).toBe(1);
			expect(runtime.items.find(({ id }) => id === holder.id)?.counters?.fuel.value).toBe(5);
			expect(runtime.items.some(({ item }) => item.uid === "expired")).toBe(true);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
