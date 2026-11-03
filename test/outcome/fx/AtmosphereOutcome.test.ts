import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { transitionAtmosphereFx } from "~/atmosphere/fx/transitionAtmosphereFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { home, room, configFn, selectionFn, settleFx } from "./AtmosphereOutcome.test/fixture";

const assertContinuousFn = (actual: AtmosphereLighting, expected: AtmosphereLighting) => {
	expect(actual.board.color).toBe(expected.board.color);
	expect(actual.items.color).toBe(expected.items.color);
	expect(actual.board.intensity).toBeCloseTo(expected.board.intensity, 12);
	expect(actual.items.intensity).toBeCloseTo(expected.items.intensity, 12);
	for (const field of [
		"bloom",
		"maxBrightness",
		"saturation",
		"shadowCapacity",
	] as const)
		expect(actual[field]).toBeCloseTo(expected[field], 12);
	expect(actual.bodies.map(({ angle }) => angle)).toEqual(
		expected.bodies.map(({ angle }) => angle),
	);
	actual.bodies.forEach((body, index) =>
		expect(body.strength).toBeCloseTo(expected.bodies[index]!.strength, 12),
	);
};

// Missing proof: ordinary authored Production must bind the physical room, not the viewed room or shared definition.
it("changes three independent room instances through an ordinary Item Line and retains selection after departure, source removal and save/load", () => {
	const source = configFn();
	const config = prepareGameConfigFn(source);
	Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* startFx();
			const owners = initial.items.filter(({ item }) => item.uid === "forge");
			const inventories: string[] = [];
			for (const owner of owners)
				inventories.push(
					yield* modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							const created = yield* resolveSpaceInstanceFx({
								runtime,
								ownerItemId: owner.id,
								spaceUid: "room",
							});
							if (created === undefined) throw new Error("Missing Inventory owner");
							return [
								created.space,
								created.runtime,
							] as const;
						}),
					),
				);
			for (const space of [
				room,
				inventories[0]!,
			]) {
				const runtime = yield* readRuntimeFx();
				const actor = runtime.items.find(
					({ item, location }) =>
						item.uid === "tool" &&
						location.scope === "board" &&
						location.space === space,
				)!;
				yield* enqueueDefaultLineFx({
					ownerItemId: actor.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1 * BackgroundSimulationWindowMs,
				});
			}
			const assigned = yield* readRuntimeFx();
			expect(assigned.currentSpace).toBe(home);
			expect(assigned.cheats.everEnabled).toBe(false);
			expect(assigned.atmosphereBySpace?.[room]?.atmosphereUid).toBe("warm");
			expect(assigned.atmosphereBySpace?.[inventories[0]!]?.atmosphereUid).toBe("warm");
			expect(assigned.atmosphereBySpace?.[inventories[1]!]).toBeUndefined();
			yield* settleFx(
				[
					selectionFn("cold"),
				],
				inventories[1]!,
			);
			const originActor = assigned.items.find(
				({ location }) => location.scope === "board" && location.space === room,
			)!;
			yield* settleFx(
				[
					{
						type: "remove",
						...constantOutcomeConditions,
					},
				],
				room,
				room,
				undefined,
				originActor.id,
			);
			yield* settleFx(
				[
					{
						type: "space",
						space: {
							type: "space",
							spaceUid: "room",
						},
						...constantOutcomeConditions,
					},
				],
				home,
			);
			yield* settleFx(
				[
					{
						type: "space",
						space: {
							type: "space",
							spaceUid: "home",
						},
						...constantOutcomeConditions,
					},
				],
				room,
			);
			const saved = yield* readRuntimeFx();
			expect(saved.items.some(({ id }) => id === originActor.id)).toBe(false);
			const encoded = encodeSerakkiSaveFn({
				state: fromRuntimeFn({
					runtime: saved,
				}),
				version: "1.0",
			});
			const decoded = yield* decodeSerakkiSaveFx(encoded);
			const restored = yield* fromStateFx({
				state: decoded.state,
			});
			expect(restored.atmosphereBySpace).toEqual(saved.atmosphereBySpace);
			for (const space of [
				room,
				...inventories,
			])
				expect(
					readSpaceAtmosphereFn({
						config,
						runtime: restored,
						space,
					}).atmosphereUid,
				).toBe(space === inventories[1] ? "cold" : "warm");
			expect(
				source.spaces.every(({ atmosphereUid }) => atmosphereUid === "atmosphere:default"),
			).toBe(true);
			expect(saved.spaceUidByInstance).toEqual(assigned.spaceUidByInstance);
		}).pipe(
			useGameFx({
				config: source,
			}),
		),
	);
});

// Missing proof: free retarget must preserve the entire sampled field, remain bounded, and roll back with a later failure.
it("coalesces ordered choices, retargets the running field without a lock, preserves noops and rolls back failed tails", () => {
	const source = configFn();
	const config = prepareGameConfigFn(source);
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const before = yield* readRuntimeFx();
			const first = yield* settleFx(
				[
					selectionFn("warm"),
					selectionFn("cold"),
				],
				room,
				home,
			);
			expect(first.type).toBe("success");
			const selected = yield* readRuntimeFx();
			expect(selected.time).toBe(before.time);
			expect(selected.items).toBe(before.items);
			expect(selected.jobs).toBe(before.jobs);
			expect(selected.atmosphereBySpace?.[home]).toBeUndefined();
			expect(selected.atmosphereBySpace?.[room]).toMatchObject({
				atmosphereUid: "cold",
				transition: {
					fromAtmosphereUid: "atmosphere:default",
					duration: 1,
					elapsed: 0,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 10 * BackgroundSimulationWindowMs,
			});
			const midway = yield* readRuntimeFx();
			const store = yield* RuntimeStoreFx;
			const committed = yield* store.read;
			expect(
				(yield* settleFx([
					selectionFn("cold"),
				])).type,
			).toBe("noop");
			expect(yield* store.read).toBe(committed);
			const sampleFn = (runtime: typeof midway, x: number) =>
				sampleAtmosphereEnvironmentFn(
					readSpaceAtmosphereFn({
						config,
						runtime,
						space: room,
					}),
					runtime.time,
					{
						x,
						y: 0.5,
						aspectRatio: 2.5,
					},
				);
			yield* settleFx([
				selectionFn("warm"),
			]);
			let retargeted = yield* readRuntimeFx();
			for (const x of [
				0,
				0.5,
				1,
			])
				assertContinuousFn(sampleFn(retargeted, x), sampleFn(midway, x));
			const restored = yield* fromStateFx({
				state: (yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						state: fromRuntimeFn({
							runtime: retargeted,
						}),
						version: "1.0",
					}),
				)).state,
			});
			expect(sampleFn(restored, 0.5)).toEqual(sampleFn(retargeted, 0.5));
			const missingSource = structuredClone(
				fromRuntimeFn({
					runtime: retargeted,
				}),
			);
			missingSource.atmosphereBySpace![room]!.transition!.blend!
				.atmospheres[0]!.atmosphereUid = "missing-source";
			expect(
				(yield* fromStateFx({
					state: missingSource,
				}).pipe(Effect.result))._tag,
			).toBe("Failure");
			const invalidWeights = structuredClone(
				fromRuntimeFn({
					runtime: retargeted,
				}),
			);
			invalidWeights.atmosphereBySpace![room]!.transition!.blend!.atmospheres[0]!.weight *=
				0.5;
			expect(
				(yield* fromStateFx({
					state: invalidWeights,
				}).pipe(Effect.result))._tag,
			).toBe("Failure");
			expect(
				(yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						state: invalidWeights,
						version: "1.0",
					}),
				).pipe(Effect.result))._tag,
			).toBe("Failure");

			for (let index = 0; index < 40; index++) {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1 * BackgroundSimulationWindowMs,
				});
				const prior = yield* readRuntimeFx();
				yield* settleFx([
					selectionFn(index % 2 === 0 ? "cold" : "warm"),
				]);
				retargeted = yield* readRuntimeFx();
				assertContinuousFn(sampleFn(retargeted, 0.5), sampleFn(prior, 0.5));
				expect(
					retargeted.atmosphereBySpace?.[room]?.transition?.blend?.atmospheres.length,
				).toBeLessThanOrEqual(source.atmospheres.length);
			}
			const stable = yield* store.read;
			const blocked = yield* settleFx([
				selectionFn("cold"),
				{
					type: "item",
					subject: "item",
					itemUid: "tool",
					quantity: {
						min: 99,
						max: 99,
					},
					placement: "drop",
					...constantOutcomeConditions,
				},
			]);
			expect(blocked.type).toBe("block");
			expect(yield* store.read).toBe(stable);
			const invalid = yield* settleFx([
				selectionFn("missing"),
			]).pipe(Effect.result);
			expect(invalid._tag).toBe("Failure");
			expect(yield* store.read).toBe(stable);
			// A spatial command may already be active when the ordinary Outcome retargets it.
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 30 * BackgroundSimulationWindowMs,
			});
			yield* transitionAtmosphereFx({
				space: room,
				atmosphereUid: "cold",
				duration: 1,
				sweep: {
					angle: 0,
					softness: 0.4,
					irregularity: 0.1,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 10 * BackgroundSimulationWindowMs,
			});
			const spatial = yield* readRuntimeFx();
			yield* settleFx([
				selectionFn("warm"),
			]);
			const uniform = yield* readRuntimeFx();
			for (const x of [
				0,
				0.5,
				1,
			])
				assertContinuousFn(sampleFn(uniform, x), sampleFn(spatial, x));
		}).pipe(
			useGameFx({
				config: source,
			}),
		),
	);
});

// Missing proof: reset has distinct stable-room versus retired-consumer semantics, while destroyed rooms never revive.
it("keeps Item reset order, retires a Space generation, and removes exact Inventory atmosphere state on destruction", () => {
	const base = configFn();
	const source = GameConfigSchema.parse({
		...base,
		spaces: base.spaces.map((entry) =>
			entry.uid !== "room"
				? entry
				: {
						...entry,
						conditions: constantConditions.conditions,
						lifetime: {
							durationMs: 1000,
							lines: [],
						},
					},
		),
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const reset = {
				type: "space-reset" as const,
				spaceUid: "room",
				...constantOutcomeConditions,
			};
			const initial = yield* readRuntimeFx();
			const generation = initial.spaceExecutionByInstance![room]!.generation;
			yield* settleFx(
				[
					selectionFn("cold"),
					reset,
					selectionFn("warm"),
				],
				room,
				room,
				{
					space: room,
					generation,
				},
			);
			const stopped = yield* readRuntimeFx();
			expect(stopped.spaceExecutionByInstance?.[room]?.generation).not.toBe(generation);
			expect(stopped.atmosphereBySpace?.[room]).toBeUndefined();
			yield* settleFx([
				reset,
				selectionFn("warm"),
			]);
			expect((yield* readRuntimeFx()).atmosphereBySpace?.[room]?.atmosphereUid).toBe("warm");
			const owner = initial.items.find(({ item }) => item.uid === "forge")!;
			const inventory = readSpaceInstanceIdFn({
				ownerItemId: owner.id,
				spaceUid: "room",
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const created = yield* resolveSpaceInstanceFx({
						runtime,
						ownerItemId: owner.id,
						spaceUid: "room",
					});
					return [
						undefined,
						created?.runtime ?? runtime,
					] as const;
				}),
			);
			yield* settleFx(
				[
					selectionFn("cold"),
				],
				inventory,
			);
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const removed = yield* forceRemoveRuntimeItemFx({
						runtime,
						item: owner,
						origin:
							owner.location.scope === "board"
								? owner.location
								: {
										scope: "board",
										space: home,
										position: {
											x: 0,
											y: 0,
										},
									},
					});
					return [
						undefined,
						removed.runtime,
					] as const;
				}),
			);
			const destroyed = yield* readRuntimeFx();
			expect(destroyed.atmosphereBySpace?.[inventory]).toBeUndefined();
			expect(destroyed.spaceUidByInstance[inventory]).toBeUndefined();
			expect(
				(yield* settleFx(
					[
						selectionFn("warm"),
					],
					inventory,
				)).type,
			).toBe("noop");
			expect(yield* readRuntimeFx()).toBe(destroyed);
			const resetGlobal = yield* resetSpaceRuntimeFx({
				runtime: destroyed,
				space: room,
				spaceUid: "home",
			});
			expect(resetGlobal.runtime.atmosphereBySpace?.[room]).toBeUndefined();
			expect(resetGlobal.runtime.spaceUidByInstance[room]).toBe("home");
			const successor = resetGlobal.runtime.items.find(
				({ item, location }) =>
					item.uid === "forge" && location.scope === "board" && location.space === room,
			)!;
			expect(successor.id).not.toBe(owner.id);
			const recreated = yield* resolveSpaceInstanceFx({
				runtime: resetGlobal.runtime,
				ownerItemId: successor.id,
				spaceUid: "room",
			});
			expect(recreated?.space).not.toBe(inventory);
			expect(recreated?.runtime.atmosphereBySpace?.[recreated.space]).toBeUndefined();
		}).pipe(
			useGameFx({
				config: source,
			}),
		),
	);
});
