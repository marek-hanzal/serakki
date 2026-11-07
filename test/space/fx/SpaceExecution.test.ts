import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { settleReactionsFx } from "~/reaction/fx/settleReactionsFx";
import { ReactionAttemptLimit } from "~/reaction/constant/ReactionAttemptLimit";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import {
	configFn,
	initializeFx,
	globalRoom,
	home,
	ownedRoomFn,
	tableFn,
	spawnFn,
	transform,
} from "./SpaceExecution.test/fixture";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";

const countsFn = (runtime: RuntimeSchema.Type, space: string) =>
	Object.fromEntries(
		[
			"ore",
			"bar",
			"fog",
			"spark",
		].map((uid) => [
			uid,
			runtime.items.filter(
				(item) =>
					item.item.uid === uid &&
					item.location.scope === "board" &&
					item.location.space === space,
			).length,
		]),
	);

// Missing proof: Space-owned clocks/activation must survive exact-instance hydration, without duplicate consumers.
it("runs one shared definition in three offscreen instances, pays Board inputs, and preserves independent interval phases through save/load", () =>
	Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* initializeFx();
			expect(initial.currentSpace).toBe(home);
			const spaces = [
				globalRoom,
				ownedRoomFn("first"),
				ownedRoomFn("second"),
			];
			expect(
				new Set(
					spaces.map((space) => initial.spaceExecutionByInstance?.[space]?.generation),
				).size,
			).toBe(3);
			const store = yield* RuntimeStoreFx;
			const before = yield* store.read;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const first = yield* store.read;
			expect(first.sequence).toBe(before.sequence + 1);
			for (const space of spaces)
				expect(countsFn(first.runtime, space)).toEqual({
					ore: 1,
					bar: 0,
					fog: 1,
					spark: 0,
				});
			for (const space of spaces)
				expect(
					first.runtime.items.find(
						(item) =>
							item.item.uid === "fog" &&
							item.location.scope === "board" &&
							item.location.space === space,
					)?.location,
				).toEqual({
					scope: "board",
					space,
					position: {
						x: 4,
						y: 0,
					},
				});
			const reentered = yield* resolveSpaceInstanceFx({
				runtime: first.runtime,
				spaceUid: "room",
			});
			expect(reentered?.runtime).toBe(first.runtime);
			const saved = StateSchema.parse(
				fromRuntimeFn({
					runtime: first.runtime,
				}),
			);
			const rejectedSave = yield* fromStateFx({
				state: {
					...saved,
					spaceExecutionByInstance: {},
				},
			}).pipe(Effect.flip);
			if (rejectedSave._tag !== "RuntimeInvalidError")
				throw new Error("Unexpected hydration failure");
			expect(rejectedSave.result.issues).toContainEqual({
				type: "space:execution",
				space: globalRoom,
				reason: "missing-state",
				reactionUid: undefined,
			});
			let resumed = yield* fromStateFx({
				state: saved,
			});
			expect(resumed.spaceExecutionByInstance).toEqual(
				first.runtime.spaceExecutionByInstance,
			);
			for (let i = 0; i < 3; i += 1) resumed = (yield* advanceRuntimeStepFx(resumed)).runtime;
			yield* assertRuntimeFx({
				runtime: resumed,
			});
			for (const space of spaces) {
				expect(countsFn(resumed, space)).toEqual({
					ore: 0,
					bar: 1,
					fog: 1,
					spark: 1,
				});
				expect(
					resumed.items.find(
						(item) =>
							item.item.uid === "bank" &&
							item.location.scope === "board" &&
							item.location.space === space,
					)?.counters?.fuel?.value,
				).toBe(1);
				expect(resumed.spaceExecutionByInstance?.[space]?.schedule).toMatchObject({
					phase: {
						remainingMs: 200,
						pulseSequence: 1,
					},
					interval: {
						remainingMs: 200,
						pulseSequence: 2,
					},
				});
				expect(resumed.spaceExecutionByInstance?.[space]?.reactions?.weather).toEqual({
					status: "fired",
					sequence: 1,
				});
			}
			const loadedAgain = yield* fromStateFx({
				state: StateSchema.parse(
					fromRuntimeFn({
						runtime: resumed,
					}),
				),
			});
			const next = (yield* advanceRuntimeStepFx(loadedAgain)).runtime;
			for (const space of spaces)
				expect(countsFn(next, space)).toEqual(countsFn(resumed, space));
			expect(first.events.filter((event) => event.type === "item:spawned")).toHaveLength(3);
			for (const event of first.events)
				if (event.type === "item:spawned") {
					expect(event.originItemId).toBeUndefined();
					expect(spaces).toContain(event.originSpace);
					expect(event.originGeneration).toBe(
						first.runtime.spaceExecutionByInstance?.[event.originSpace ?? ""]
							?.generation,
					);
				}
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	));

// Missing proof: canonical timer and queued Item work must never claim/spend the same available cohort twice.
it("settles Space pulses before the Item queue, skips blocked pulses atomically, and keeps a true blocked Reaction waiting", () =>
	Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* initializeFx(false, true);
			yield* enqueueDefaultLineFx({
				ownerItemId: "producer",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			let runtime = yield* readRuntimeFx();
			expect(countsFn(runtime, globalRoom)).toEqual({
				ore: 0,
				bar: 1,
				fog: 0,
				spark: 0,
			});
			expect(runtime.jobs).toHaveLength(0);
			expect(runtime.jobQueue).toHaveLength(1);
			expect(
				runtime.items.find((item) => item.item.uid === "bank")?.counters?.fuel?.value,
			).toBe(0);
			const snapshot = fromRuntimeFn({
				runtime,
			});
			runtime = (yield* advanceRuntimeStepFx(
				yield* fromStateFx({
					state: StateSchema.parse(snapshot),
				}),
			)).runtime;
			expect(countsFn(runtime, globalRoom)).toEqual({
				ore: 0,
				bar: 1,
				fog: 0,
				spark: 0,
			});
			expect(
				runtime.spaceExecutionByInstance?.[globalRoom]?.schedule?.interval.pulseSequence,
			).toBe(2);
			expect(runtime.spaceExecutionByInstance?.[globalRoom]?.reactions?.weather.status).toBe(
				"waiting",
			);
			expect(runtime.spaceExecutionByInstance?.[globalRoom]?.generation).toBe(
				initial.spaceExecutionByInstance?.[globalRoom]?.generation,
			);
			const bar = runtime.items.find((item) => item.item.uid === "bar");
			if (bar?.location.scope !== "board") throw new Error("Missing output");
			const freed = yield* forceRemoveRuntimeItemFx({
				item: bar,
				origin: bar.location,
				runtime,
			});
			const fulfilled = (yield* advanceRuntimeStepFx(freed.runtime)).runtime;
			expect(countsFn(fulfilled, globalRoom)).toEqual({
				ore: 0,
				bar: 0,
				fog: 1,
				spark: 0,
			});
			expect(fulfilled.spaceExecutionByInstance?.[globalRoom]?.reactions?.weather).toEqual({
				status: "fired",
				sequence: 1,
			});
		}).pipe(
			useGameFx({
				config: configFn(
					{
						width: 3,
						interval: [
							{
								uid: "interval",
								intervalMs: 100,
								lines: [
									{
										...transform,
										weight: 1,
									},
								],
							},
						],
						reactions: [
							{
								uid: "weather",
								title: "Weather",
								conditionUid: "condition:daytime",
								type: "sequence",
								outcome: [
									spawnFn("fog"),
								],
							},
						],
					},
					1,
				),
			}),
		),
	));

// Missing proof: a reset keeps the address but retires the exact old schedule and remaining table tail.
it.each([
	"interval",
	"phase",
] as const)("retires a generation reset by %s before its remaining timer work", (kind) => {
	const reset: DirectOutcomeSequenceSchema.Type = {
		type: "sequence",
		outcome: [
			{
				type: "space-reset",
				spaceUid: "alternate",
			},
			spawnFn("spark"),
		],
	};
	return Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* initializeFx();
			const first = (yield* advanceRuntimeStepFx(initial)).runtime;
			const token = initial.spaceExecutionByInstance?.[globalRoom]?.generation;
			expect(first.spaceUidByInstance[globalRoom]).toBe("alternate");
			expect(first.spaceExecutionByInstance?.[globalRoom]?.generation).not.toBe(token);
			expect(
				first.spaceExecutionByInstance?.[globalRoom]?.schedule?.interval.remainingMs,
			).toBe(100);
			expect(countsFn(first, globalRoom).spark).toBe(0);
			const next = (yield* advanceRuntimeStepFx(first)).runtime;
			expect(countsFn(next, globalRoom).spark).toBe(1);
			expect(
				next.items.find(
					(item) =>
						item.item.uid === "spark" &&
						item.location.scope === "board" &&
						item.location.space === globalRoom,
				)?.location,
			).toEqual({
				scope: "board",
				space: globalRoom,
				position: {
					x: 2,
					y: 0,
				},
			});
			const owner = next.items.find(({ id }) => id === "first");
			if (owner?.location.scope !== "board") throw new Error("Missing owner");
			const destroyed = yield* forceRemoveRuntimeItemFx({
				item: owner,
				origin: owner.location,
				runtime: next,
			});
			expect(destroyed.runtime.spaceUidByInstance[ownedRoomFn("first")]).toBeUndefined();
			expect(
				destroyed.runtime.spaceExecutionByInstance?.[ownedRoomFn("first")],
			).toBeUndefined();
			expect(destroyed.runtime.spaceExecutionByInstance?.[ownedRoomFn("second")]).toEqual(
				next.spaceExecutionByInstance?.[ownedRoomFn("second")],
			);
			const rebuilt = yield* resetSpaceRuntimeFx({
				runtime: destroyed.runtime,
				space: globalRoom,
				spaceUid: "room",
			});
			expect(rebuilt.runtime.spaceExecutionByInstance?.[globalRoom]?.generation).not.toBe(
				token,
			);
			yield* fromStateFx({
				state: StateSchema.parse(
					fromRuntimeFn({
						runtime: rebuilt.runtime,
					}),
				),
			});
		}).pipe(
			useGameFx({
				config: configFn({
					interval:
						kind === "interval"
							? [
									{
										uid: "interval",
										...reset,
										intervalMs: 100,
									},
									{
										uid: "phase",
										type: "sequence",
										intervalMs: 100,
										outcome: [
											spawnFn("spark"),
										],
									},
								]
							: [
									{
										uid: "phase",
										...reset,
										intervalMs: 100,
									},
								],
					reactions: [],
				}),
			}),
		),
	);
});

// Missing proof: reset/spawn feedback must share one finite budget across the Item/Space boundary.
it("rejects a mixed Space-to-Item-to-reset cascade as one phase", () => {
	const base = configFn({
		board: [],
		interval: undefined,
		reactions: [
			{
				uid: "weather",
				title: "Weather",
				conditionUid: "condition:daytime",
				lines: [
					{
						uid: "space:fog",
						title: "Spawn actor",
						input: [],
						outcome: tableFn([
							spawnFn("producer"),
						]),
						weight: 1,
					},
				],
			},
		],
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			producer: {
				...base.items.producer,
				production: undefined,

				reactions: [
					{
						uid: "reset",
						title: "Reset",
						conditionUid: "condition:daytime",
						lines: [
							{
								uid: "producer:reset",
								title: "Reset",
								input: [],
								outcome: tableFn([
									{
										type: "space-reset",
										spaceUid: "room",
									},
								]),
								weight: 1,
							},
						],
					},
				],
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* initializeFx(false);
			const settled = yield* settleReactionsFx(initial);
			expect(settled.limited).toBe(true);
			expect(settled.attempts).toBe(ReactionAttemptLimit + 1);
			expect(settled.facts).toEqual([]);
			expect(settled.runtime.items).toEqual(initial.items);
			expect(settled.runtime.spaceExecutionByInstance?.[globalRoom]?.generation).toBe(
				initial.spaceExecutionByInstance?.[globalRoom]?.generation,
			);
			expect(
				settled.runtime.spaceExecutionByInstance?.[globalRoom]?.reactions?.weather,
			).toEqual({
				status: "faulted",
				sequence: 1,
			});
			expect((yield* settleReactionsFx(settled.runtime)).attempts).toBe(0);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

// Missing proof: saved Space seed composition must preserve actual weighted/Chance outcomes, not only receipt fields.
it("preserves weighted and Chance pulse results across a split save/load run", () => {
	const config = configFn({
		board: [],
		width: 16,
		reactions: [],
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					"fog",
					"spark",
				].map((uid) => ({
					weight: uid === "fog" ? 2 : 5,
					uid: `space:${uid}`,
					title: uid,
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 0.65,
										outcome: [
											spawnFn(uid),
										],
									},
								],
							},
						],
					},
				})),
			},
		],
	});
	let ordinal = 0;
	Effect.runSync(
		Effect.gen(function* () {
			let initial = yield* initializeFx(false);
			for (let i = 0; i < 2; i += 1) initial = (yield* advanceRuntimeStepFx(initial)).runtime;
			const saved = StateSchema.parse(
				fromRuntimeFn({
					runtime: initial,
				}),
			);
			let uninterrupted = initial;
			let resumed = yield* fromStateFx({
				state: saved,
			});
			for (let i = 0; i < 5; i += 1) {
				uninterrupted = (yield* advanceRuntimeStepFx(uninterrupted)).runtime;
				resumed = (yield* advanceRuntimeStepFx(resumed)).runtime;
			}
			const semanticFn = (runtime: RuntimeSchema.Type) =>
				runtime.items
					.filter(
						(item) =>
							item.location.scope === "board" && item.location.space === globalRoom,
					)
					.map((item) => ({
						itemUid: item.item.uid,
						location: item.location,
					}))
					.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
			expect(semanticFn(resumed).length).toBeGreaterThan(0);
			expect(semanticFn(resumed)).toEqual(semanticFn(uninterrupted));
			expect(resumed.spaceExecutionByInstance).toEqual(
				uninterrupted.spaceExecutionByInstance,
			);
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `space-rng:${++ordinal}`),
			),
		),
	);
});
