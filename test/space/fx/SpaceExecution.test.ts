import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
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
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import {
	configFn,
	initializeFx,
	globalRoom,
	home,
	ownedRoomFn,
	spawnFn,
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

// Missing proof: Space-owned clocks must survive exact-instance hydration, without duplicate consumers.
it("runs direct plans in three offscreen instances and preserves independent interval phases through save/load", () =>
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
					fog: 0,
					spark: 0,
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
					ore: 1,
					bar: 2,
					fog: 0,
					spark: 1,
				});
				expect(
					resumed.items.find(
						(item) =>
							item.item.uid === "bank" &&
							item.location.scope === "board" &&
							item.location.space === space,
					)?.counters?.fuel?.value,
				).toBe(2);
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
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const pulse = yield* store.read;
			const spawned = pulse.events.filter((event) => event.type === "item:spawned");
			expect(spawned).toHaveLength(3);
			for (const event of spawned) {
				expect(event.originItemId).toBeUndefined();
				expect(spaces).toContain(event.originSpace);
				expect(event.originGeneration).toBe(
					pulse.runtime.spaceExecutionByInstance?.[event.originSpace ?? ""]?.generation,
				);
			}
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	));

// A blocked periodic attempt consumes its own pulse without retaining an action.
it("skips blocked Space pulses and retries after placement becomes possible", () =>
	Effect.runSync(
		Effect.gen(function* () {
			yield* initializeFx(false);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			let runtime = yield* readRuntimeFx();
			expect(countsFn(runtime, globalRoom)).toEqual({
				ore: 1,
				bar: 1,
				fog: 0,
				spark: 0,
			});
			runtime = (yield* advanceRuntimeStepFx(
				yield* fromStateFx({
					state: StateSchema.parse(
						fromRuntimeFn({
							runtime,
						}),
					),
				}),
			)).runtime;
			expect(countsFn(runtime, globalRoom)).toEqual({
				ore: 1,
				bar: 1,
				fog: 0,
				spark: 0,
			});
			expect(
				runtime.spaceExecutionByInstance?.[globalRoom]?.schedule?.interval.pulseSequence,
			).toBe(2);
			for (const uid of [
				"bar",
				"bank",
			]) {
				const item = runtime.items.find((item) => item.item.uid === uid);
				if (item === undefined) throw Error("Missing occupied cell");
				runtime = (yield* forceRemoveRuntimeItemFx({
					item,
					origin: item.location,
					runtime,
				})).runtime;
			}
			const fulfilled = (yield* advanceRuntimeStepFx(runtime)).runtime;
			expect(countsFn(fulfilled, globalRoom)).toEqual({
				ore: 1,
				bar: 1,
				fog: 0,
				spark: 0,
			});
		}).pipe(
			useGameFx({
				config: configFn({
					width: 3,
					interval: [
						{
							uid: "interval",
							intervalMs: 100,
							type: "sequence",
							outcome: [
								spawnFn("bar"),
							],
						},
					],
				}),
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
				}),
			}),
		),
	);
});

// Missing proof: saved Space seed composition must preserve actual weighted/Chance outcomes, not only receipt fields.
it("preserves weighted and Chance pulse results across a split save/load run", () => {
	const config = configFn({
		board: [],
		width: 16,
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 2,
						roll: [
							{
								chance: 0.65,
								outcome: [
									spawnFn("fog"),
								],
							},
						],
					},
					{
						type: "roll",
						weight: 5,
						roll: [
							{
								chance: 0.65,
								outcome: [
									spawnFn("spark"),
								],
							},
						],
					},
				],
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
