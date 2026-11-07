import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
import {
	createReactionInputsConfigFn,
	createReactionBlockedConfigFn,
	createReactionCycleConfigFn,
} from "./settleReactionsFx.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { match } from "ts-pattern";
import { settleReactionsFx } from "~/reaction/fx/settleReactionsFx";
import { ReactionAttemptLimit } from "~/reaction/constant/ReactionAttemptLimit";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { timeConditions } from "~test/condition/support/timeConditions";
import {
	addRuntimeItemFx,
	conditionFn,
	createReactionConfigFn,
	locationFn,
	outcomeTableFn,
	setCounterFn,
	valueFn,
} from "./settleReactionsFx.test/fixture";

// Later Outcomes must see earlier acknowledgements, including the terminal removal snapshot.
it("acknowledges a no-op before the next Reaction removes its owner", () => {
	const config = createReactionConfigFn({
		source: {
			reactions: [
				{
					uid: "ack",
					title: "Acknowledge",
					conditionUid: "condition:daytime",
					type: "sequence",
					outcome: [
						{
							type: "remove",
							available: "condition:nighttime",
						},
					],
				},
				{
					uid: "retire",
					title: "Retire",
					conditionUid: "condition:daytime",
					lines: [
						{
							uid: "retire-line",
							title: "Retire",
							input: [],
							weight: 1,
							outcome: outcomeTableFn([
								{
									type: "remove",
								},
							]),
						},
					],
				},
			],
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "source",
				location: locationFn(0),
			});
			const seed = yield* readRuntimeFx();
			const settled = yield* settleReactionsFx(seed);
			expect(settled.attempts).toBe(2);
			expect(settled.runtime.items).toEqual([]);
			const removed = projectCommittedEngineFactsFn({
				previousRuntime: seed,
				runtime: settled.runtime,
				facts: settled.facts,
			}).find((event) => event.type === "item:removed");
			expect(removed?.snapshot.reactions).toEqual({
				ack: {
					status: "fired",
					sequence: 1,
				},
				retire: {
					status: "waiting",
					sequence: 2,
				},
			});
			expect(removed?.snapshot.reactionSequence).toBe(2);
			expect(seed.items[0]?.reactions).toEqual({
				ack: {
					status: "armed",
					sequence: 0,
				},
				retire: {
					status: "armed",
					sequence: 0,
				},
			});
			expect(seed.items[0]?.reactionSequence).toBeUndefined();
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

// Protect exact instance edges and saved observation history; evaluator primitive semantics already have their own proofs.
it("observes directional Pattern changes per instance, rearms on false and never replays saved active reactions", () => {
	const sensor = conditionFn({
		type: "pattern",
		not: false,
		cells: [
			{
				dx: 1,
				dy: 0,
				expect: {
					type: "item",
					itemUid: "target",
				},
			},
		],
	});
	const config = createReactionConfigFn({
		source: {
			conditions: [
				...timeConditions.conditions,
				sensor.condition,
			],
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "a",
				itemUid: "source",
				location: locationFn(0),
			});
			yield* spawnItemFx({
				id: "b",
				itemUid: "source",
				location: locationFn(3),
			});
			yield* spawnItemFx({
				id: "permit",
				itemUid: "target",
				location: locationFn(1),
			});
			const seed = yield* readRuntimeFx();
			const first = yield* advanceRuntimeStepFx(seed);
			expect([
				valueFn(first.runtime, "a"),
				valueFn(first.runtime, "b"),
			]).toEqual([
				1,
				0,
			]);
			const stable = yield* advanceRuntimeStepFx(first.runtime);
			expect(valueFn(stable.runtime, "a")).toBe(1);
			const wrongSide = yield* advanceRuntimeStepFx({
				...stable.runtime,
				items: stable.runtime.items.map((item) =>
					item.id === "permit"
						? {
								...item,
								location: locationFn(2),
							}
						: item,
				),
			});
			expect(valueFn(wrongSide.runtime, "b")).toBe(0);
			const moved = {
				...wrongSide.runtime,
				items: wrongSide.runtime.items.map((item) =>
					item.id === "permit"
						? {
								...item,
								location: locationFn(4),
							}
						: item,
				),
			};
			const second = yield* advanceRuntimeStepFx(moved);
			expect([
				valueFn(second.runtime, "a"),
				valueFn(second.runtime, "b"),
			]).toEqual([
				1,
				1,
			]);
			const saved = (yield* decodeSerakkiSaveFx(
				encodeSerakkiSaveFn({
					version: "1.0",
					state: fromRuntimeFn({
						runtime: second.runtime,
					}),
				}),
			)).state;
			const restored = yield* fromStateFx({
				state: saved,
			});
			expect(
				fromRuntimeFn({
					runtime: restored,
				}),
			).toEqual(saved);
			const loadedStep = yield* advanceRuntimeStepFx(restored);
			expect([
				valueFn(loadedStep.runtime, "a"),
				valueFn(loadedStep.runtime, "b"),
			]).toEqual([
				1,
				1,
			]);
			const ownerMoved = {
				...loadedStep.runtime,
				items: loadedStep.runtime.items.map((item) =>
					match(item.id)
						.with("a", () => ({
							...item,
							location: locationFn(3),
						}))
						.with("b", () => ({
							...item,
							location: locationFn(0),
						}))
						.otherwise(() => item),
				),
			};
			expect(valueFn((yield* advanceRuntimeStepFx(ownerMoved)).runtime, "a")).toBe(2);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

// Immediate inputs lack Production buffers; protect pending activation and exact atomic cohort allocation.
it("waits for missing inputs, then pays once and fills narrow minima before broad optional supply", () => {
	const config = createReactionInputsConfigFn();
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "source",
				location: locationFn(0),
			});
			const rejected = yield* settleReactionsFx(yield* readRuntimeFx());
			expect(rejected.attempts).toBe(1);
			expect(valueFn(rejected.runtime, "owner", "energy")).toBe(10);
			const restored = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: rejected.runtime,
				}),
			});
			let stocked = yield* addRuntimeItemFx(restored, "near", "target", 1);
			stocked = yield* addRuntimeItemFx(stocked, "far", "target", 4);
			const applied = yield* settleReactionsFx(stocked);
			expect(applied.attempts).toBe(1);
			expect([
				valueFn(applied.runtime, "owner", "energy"),
				valueFn(applied.runtime, "owner"),
			]).toEqual([
				7,
				1,
			]);
			expect(applied.runtime.items.map(({ id }) => id).sort()).toEqual([
				"near",
				"owner",
			]);
			expect(applied.runtime.items.find(({ id }) => id === "near")?.location).toEqual(
				locationFn(1),
			);
			expect(applied.runtime.jobs).toEqual([]);
			expect(applied.runtime.jobQueue).toEqual([]);
			expect(
				applied.runtime.items.find(({ id }) => id === "owner")?.reactions?.watch,
			).toEqual({
				status: "fired",
				sequence: 1,
			});
			expect((yield* settleReactionsFx(applied.runtime)).attempts).toBe(0);
			const rearmed = yield* settleReactionsFx(
				setCounterFn(applied.runtime, "owner", "gate", 0),
			);
			const pendingAgain = yield* settleReactionsFx(
				setCounterFn(rearmed.runtime, "owner", "gate", 1),
			);
			expect(
				pendingAgain.runtime.items.find(({ id }) => id === "owner")?.reactions?.watch,
			).toEqual({
				status: "waiting",
				sequence: 2,
			});
			const cancelled = yield* settleReactionsFx(
				setCounterFn(pendingAgain.runtime, "owner", "gate", 0),
			);
			expect(
				cancelled.runtime.items.find(({ id }) => id === "owner")?.reactions?.watch.status,
			).toBe("armed");
			const events = projectCommittedEngineFactsFn({
				previousRuntime: stocked,
				runtime: applied.runtime,
				facts: applied.facts,
			});
			expect(
				events.some(
					(event) => event.type === "item:consumed" && event.sourceItemId === "far",
				),
			).toBe(true);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("rolls back blocked payment and Outcomes, keeps the seeded choice and retries until output fits", () => {
	const config = createReactionBlockedConfigFn();
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "source",
				location: locationFn(0),
			});
			yield* spawnItemFx({
				id: "material",
				itemUid: "target",
				location: locationFn(1),
			});
			yield* spawnItemFx({
				id: "blocker",
				itemUid: "blocker",
				location: locationFn(2),
			});
			const seed = yield* readRuntimeFx();
			const blocked = yield* settleReactionsFx(seed);
			expect([
				valueFn(blocked.runtime, "owner", "energy"),
				valueFn(blocked.runtime, "owner"),
			]).toEqual([
				10,
				0,
			]);
			expect(blocked.runtime.items.map(({ id }) => id)).toEqual(
				seed.items.map(({ id }) => id),
			);
			expect(blocked.facts).toEqual([]);
			expect(
				blocked.runtime.items.find(({ id }) => id === "owner")?.reactions?.watch,
			).toEqual({
				status: "waiting",
				sequence: 1,
			});
			const freed = {
				...blocked.runtime,
				items: blocked.runtime.items.filter(({ id }) => id !== "blocker"),
			};
			const later = yield* settleReactionsFx(freed);
			expect((yield* settleReactionsFx(blocked.runtime)).facts).toEqual([]);
			expect(later.attempts).toBe(1);
			expect(valueFn(later.runtime, "owner", "energy")).toBe(7);
			expect(valueFn(later.runtime, "owner")).toBe(1);
			expect(later.runtime.items.filter((item) => item.item.uid === "output")).toHaveLength(
				2,
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

// A content cycle must remain contained and must not resubmit its unchanged initial stimulus every Tick.
it("admits the complete entry cohort but rejects a cyclic cascade as one phase and faults its entry windows", () => {
	const cohortConfig = createReactionConfigFn({
		width: 16,
		height: 16,
		source: {
			reactions: [
				{
					uid: "watch",
					title: "Watch",
					conditionUid: "condition:daytime",
					lines: [
						{
							...requireReactionLinesFn(
								createReactionConfigFn().items.source.reactions?.[0],
							)[0],
							weight: 1,
						},
					],
				},
			],
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "seed",
				itemUid: "source",
				location: locationFn(0),
			});
			const seed = yield* readRuntimeFx();
			const owner = seed.items[0];
			if (owner === undefined) throw new Error("Missing cohort owner");
			const population = ReactionAttemptLimit + 2;
			const runtime = {
				...seed,
				items: Array.from(
					{
						length: population,
					},
					(_, index) => ({
						...owner,
						id: `cohort:${index}`,
						location: locationFn(index % 16, Math.floor(index / 16)),
					}),
				),
			};
			const settled = yield* settleReactionsFx(runtime);
			expect(settled.limited).toBe(false);
			expect(settled.attempts).toBe(population);
			expect(
				settled.runtime.items.every((item) => item.reactions?.watch.status === "fired"),
			).toBe(true);
			expect((yield* settleReactionsFx(settled.runtime)).attempts).toBe(0);
		}).pipe(
			useGameFx({
				config: cohortConfig,
			}),
		),
	);
	const config = createReactionCycleConfigFn();
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "source",
				location: locationFn(0),
			});
			const rejected = yield* settleReactionsFx(yield* readRuntimeFx());
			expect(rejected.limited).toBe(true);
			expect(rejected.attempts).toBe(ReactionAttemptLimit + 1);
			expect(valueFn(rejected.runtime, "owner", "energy")).toBe(0);
			expect(rejected.facts).toEqual([]);
			expect(rejected.runtime.items[0]?.reactions).toEqual({
				up: {
					status: "faulted",
					sequence: 1,
				},
				down: {
					status: "armed",
					sequence: 0,
				},
			});
			const next = yield* settleReactionsFx(rejected.runtime);
			expect(next.limited).toBe(false);
			expect(next.attempts).toBe(0);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
