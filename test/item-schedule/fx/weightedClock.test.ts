import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { optimizeGameConfigFn } from "~/game-config/fn/optimizeGameConfigFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import * as ConditionGate from "~/condition/fx/evaluateConditionGateFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { attemptItemTimerLineFx } from "~/item-schedule/fx/attemptItemTimerLineFx";
import { selectItemLineFx } from "~/item-definition/fx/selectItemLineFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig, spawnClockItemFx } from "./clockSchedule.test/fixture";

const weightedLines = [
	createLine({
		uid: "light",
		outcome: createOutput([
			{
				itemUid: "result",
			},
		]),
	}),
	createLine({
		uid: "heavy",
		outcome: createOutput([
			{
				itemUid: "expired",
			},
		]),
	}),
];

const chanceLines = weightedLines.map((line) =>
	LineSchema.parse({
		...line,
		outcome: {
			type: "roll-set",
			sets: readOutcomeSetsFn(line.outcome).map((set) => ({
				...set,
				roll: readOutcomeRollsFn(set).map((roll) => ({
					...roll,
					chance: 0.5,
				})),
			})),
		},
	}),
);

describe("weighted Clock admission", () => {
	it("keeps ordered weighted rolls on the same pulse seeds when optimized and hydrated", () => {
		const incrementFn = (delta: number) => ({
			type: "counter" as const,
			target: {
				type: "self" as const,
			},
			counterUid: "pulses",
			delta,
		});
		const config = createClockConfig({
			production: undefined,
			counters: [
				{
					uid: "pulses",
					title: "Pulses",
					initial: 0,
					min: 0,
				},
			],
			interval: [
				{
					uid: "interval",
					intervalMs: 100,
					lines: [
						{
							uid: "pulse",
							title: "Pulse",
							weight: 7,
							input: [],
							available: "condition:clock:self",
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 2,
										available: "condition:clock:self",
										roll: [
											{
												chance: 0,
												outcome: [
													incrementFn(1000),
												],
											},
											{
												chance: 0.45,
												outcome: [
													incrementFn(1),
												],
											},
											{
												chance: 1,
												outcome: [
													incrementFn(10),
												],
											},
											{
												chance: 0.5,
												outcome: [
													incrementFn(2),
												],
											},
										],
									},
									{
										type: "roll",
										weight: 5,
										roll: [
											{
												chance: 0.7,
												outcome: [
													incrementFn(3),
												],
											},
											{
												chance: 1,
												outcome: [
													incrementFn(4),
												],
											},
										],
									},
									{
										type: "sequence",
										weight: 99,
										available: "condition:clock:not-self",
										outcome: [
											incrementFn(1000),
										],
									},
								],
							},
						},
					],
				},
			],
		});
		const optimized = optimizeGameConfigFn(config);
		expect(optimized.items.clock.interval?.[0]).toMatchObject({
			type: "roll-set",
			available: "condition:clock:self",
		});
		const state = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const first = yield* replayRuntimeStepsFx({
					runtime: yield* readRuntimeFx(),
					elapsedMs: 300,
				});
				return StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: first.runtime,
							}),
						),
					),
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(state.items[0]?.schedule?.interval.pulseSequence).toBe(3);

		const replay = Effect.gen(function* () {
			const { facts, runtime } = yield* replayRuntimeStepsFx({
				runtime: yield* readRuntimeFx(),
				elapsedMs: 3000,
			});
			return {
				facts,
				state: fromRuntimeFn({
					runtime,
				}),
			};
		});
		const weighted = Effect.runSync(
			replay.pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		const direct = Effect.runSync(
			replay.pipe(
				useGameFx({
					config: optimized,
					state,
				}),
			),
		);
		expect(weighted.facts.length).toBeGreaterThanOrEqual(30);
		expect(direct).toEqual(weighted);
		expect(direct.state.items[0]?.schedule?.interval.pulseSequence).toBe(33);
	});

	it("evaluates the selected Item timer Line's gates once while settling its output", () => {
		let evaluations = 0;
		const evaluateFx = ConditionGate.evaluateConditionGateFx;
		const spy = vi.spyOn(ConditionGate, "evaluateConditionGateFx").mockImplementation((props) =>
			evaluateFx(props).pipe(
				Effect.tap(() =>
					Effect.sync(() => {
						if (props.conditionUid === "condition:clock:self") evaluations++;
					}),
				),
			),
		);
		try {
			Effect.runSync(
				Effect.gen(function* () {
					const owner = yield* spawnClockItemFx();
					const result = yield* attemptItemTimerLineFx({
						intervalUid: "interval",
						item: owner,
						origin: owner.location,
						runtime: yield* readRuntimeFx(),
						randomSeed: "single-gate-pulse",
					});
					expect(result.runtime.items.some(({ item }) => item.uid === "result")).toBe(
						true,
					);
					expect(evaluations).toBe(1);
				}).pipe(
					useGameFx({
						config: createClockConfig({
							production: undefined,
							interval: [
								{
									uid: "interval",
									intervalMs: 100,
									lines: [
										{
											...weightedLines[0],
											available: "condition:clock:self",
											weight: 1,
										},
									],
								},
							],
						}),
					}),
				),
			);
		} finally {
			spy.mockRestore();
		}
	});
	it("excludes failed positive and negated gates before selecting a timer Line", () => {
		const selected = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnClockItemFx();
				const runtime = yield* readRuntimeFx();
				return (yield* selectItemLineFx({
					intervalUid: "interval",
					origin: owner.location,
					randomSeed: "single-eligible-pulse",
					runtime,
					item: owner,
				})).line?.uid;
			}).pipe(
				useGameFx({
					config: createClockConfig({
						production: undefined,
						interval: [
							{
								uid: "interval",
								intervalMs: 100,
								lines: [
									{
										...weightedLines[0],
										uid: "gated",
										available: "condition:clock:permit",
										weight: 999,
									},
									{
										...weightedLines[0],
										uid: "vetoed",
										available: "condition:clock:not-self",
										weight: 999,
									},
									{
										...weightedLines[0],
										uid: "hidden",
										available: "condition:clock:self",
										weight: 1,
									},
								],
							},
						],
					}),
				}),
			),
		);
		expect(selected).toBe("hidden");
	});

	it("uses relative weights and reproduces the same pulse sequence after hydration and regrouped ticks", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnClockItemFx();
				const runtime = yield* readRuntimeFx();
				const draws: string[] = [];
				const lifetimeDraws: string[] = [];
				const outcomeDraws: {
					lineUid: string;
					passed: boolean;
				}[] = [];
				for (let pulseSequence = 0; pulseSequence < 300; pulseSequence++) {
					const randomSeed = `pulse:${pulseSequence}`;
					const line = yield* selectItemLineFx({
						intervalUid: "interval",
						origin: owner.location,
						randomSeed,
						runtime,
						item: {
							...owner,
							schedule: {
								...owner.schedule,
								interval: {
									...owner.schedule!.interval,
									pulseSequence,
								},
							},
						},
					});
					if (line.line !== undefined) {
						draws.push(line.line.uid);
						const attempted = yield* attemptItemTimerLineFx({
							intervalUid: "interval",
							item: owner,
							origin: owner.location,
							runtime,
							randomSeed,
						});
						outcomeDraws.push({
							lineUid: line.line.uid,
							passed: attempted.runtime.items.length > runtime.items.length,
						});
					}
					const lifetimeLine = yield* selectItemLineFx({
						intervalUid: "phase",
						origin: owner.location,
						randomSeed,
						runtime,
						item: owner,
					});
					if (lifetimeLine.line !== undefined) lifetimeDraws.push(lifetimeLine.line.uid);
				}
				const first = yield* replayRuntimeStepsFx({
					runtime,
					elapsedMs: 1000,
				});
				const restored = yield* fromStateFx({
					state: fromRuntimeFn({
						runtime: first.runtime,
					}),
				});
				const resumed = yield* replayRuntimeStepsFx({
					runtime: restored,
					elapsedMs: 1000,
				});
				const uninterrupted = yield* replayRuntimeStepsFx({
					runtime,
					elapsedMs: 2000,
				});
				return {
					draws,
					lifetimeDraws,
					outcomeDraws,
					started: first.runtime,
					resumed: resumed.runtime,
					uninterrupted: uninterrupted.runtime,
				};
			}).pipe(
				useGameFx({
					config: createClockConfig({
						production: undefined,
						interval: [
							{
								uid: "interval",
								intervalMs: 100,
								lines: [
									{
										...chanceLines[0],
										weight: 1,
									},
									{
										...chanceLines[1],
										weight: 9,
									},
								],
							},
							{
								uid: "phase",
								intervalMs: 10_000,
								lines: [
									{
										...chanceLines[0],
										uid: "lifetime:light",
										weight: 9,
									},
									{
										...chanceLines[1],
										uid: "lifetime:heavy",
										weight: 1,
									},
								],
							},
						],
					}),
				}),
			),
		);
		// Fixed owner/cursor seeds make this a repeatable distribution regression, not a probabilistic test.
		expect(result.draws.filter((id) => id === "heavy").length).toBeGreaterThan(240);
		expect(result.draws).toContain("light");
		expect(result.lifetimeDraws.filter((id) => id === "lifetime:light").length).toBeGreaterThan(
			240,
		);
		expect(result.lifetimeDraws).toContain("lifetime:heavy");
		// The first Outcome chance must not reuse the draw that selected its Line.
		for (const { uid } of weightedLines) {
			const selected = result.outcomeDraws.filter(({ lineUid }) => lineUid === uid);
			const passed = selected.filter((draw) => draw.passed).length;
			expect(passed).toBeGreaterThan(selected.length * 0.25);
			expect(passed).toBeLessThan(selected.length * 0.75);
		}
		expect(result.started.items.some(({ item }) => item.uid !== "clock")).toBe(true);
		expect(
			result.resumed.items.map(({ item, location }) => ({
				itemUid: item.uid,
				location,
			})),
		).toEqual(
			result.uninterrupted.items.map(({ item, location }) => ({
				itemUid: item.uid,
				location,
			})),
		);
		expect(result.resumed.items[0].schedule).toEqual(result.uninterrupted.items[0].schedule);
		expect(result.resumed.items[0].schedule?.interval.pulseSequence).toBe(20);
	});

	it("consumes an empty or rejected pulse without falling back to a runnable sibling", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnClockItemFx();
				const runtime = yield* readRuntimeFx();
				const selected = yield* selectItemLineFx({
					intervalUid: "interval",
					origin: owner.location,
					randomSeed: `serakki:interval:v2:${owner.id}:${owner.item.uid}:0`,
					item: owner,
					runtime,
				});
				if (selected.line === undefined) throw new Error("Expected a selected line");
				const selectedLine = selected.line;
				const interval = owner.item.interval?.[0];
				if (interval === undefined || interval.type !== undefined)
					throw new Error("Missing timer pool");
				// Only the drawn Line overflows capacity; the sibling can still place its output.
				const blocked: RuntimeSchema.Type = {
					...runtime,
					items: [
						{
							...owner,
							item: {
								...owner.item,
								interval: [
									{
										...interval,
										lines: interval.lines.map((candidate) =>
											candidate.uid === selectedLine.uid
												? {
														...candidate,
														...candidate,
														outcome: createOutput(
															Array.from(
																{
																	length: 13,
																},
																() => ({
																	itemUid: "result",
																}),
															),
														),
													}
												: candidate,
										),
									},
								],
							},
						},
					],
				};
				const rejected = yield* advanceItemSchedulesFx({
					stepStart: blocked,
					runtime: blocked,
				});
				const disabled = {
					...runtime,
					items: [
						{
							...owner,
							item: {
								...owner.item,
								interval: [
									{
										...interval,
										lines: interval.lines.map((reference) => ({
											...reference,
											available: "condition:nighttime",
										})),
									},
								],
							},
						},
					],
				};
				const empty = yield* advanceItemSchedulesFx({
					stepStart: disabled,
					runtime: disabled,
				});
				return {
					rejected,
					empty,
				};
			}).pipe(
				useGameFx({
					config: createClockConfig({
						production: undefined,
						interval: [
							{
								uid: "interval",
								intervalMs: 100,
								lines: [
									{
										...weightedLines[0],
										weight: 1,
									},
									{
										...weightedLines[1],
										weight: 9,
									},
								],
							},
						],
					}),
				}),
			),
		);
		for (const step of [
			result.rejected,
			result.empty,
		]) {
			expect(step.runtime.jobQueue).toEqual([]);
			expect(step.runtime.items).toHaveLength(1);
			expect(step.runtime.items[0].item.uid).toBe("clock");
			expect(step.runtime.items[0].schedule?.interval.pulseSequence).toBe(1);
		}
	});
});
