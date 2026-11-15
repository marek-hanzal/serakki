import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	spaceIdFn,
	AtmosphereTestUids as A,
	configFn,
	selectionFn,
	settleFx,
} from "./AtmosphereOutcome.test/fixture";

// Authored Production binds the physical room, independent of the viewed room and shared definition.
it("changes three independent room instances through an ordinary Item Line and retains selection after departure, source removal and save/load", () => {
	const source = configFn();
	const config = prepareGameConfigFn(source);
	Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* startFx();
			const home = spaceIdFn(initial, U.home);
			const room = spaceIdFn(initial);
			const owners = initial.items.filter(({ item }) => item.uid === U.forge);
			const inventories: RuntimeIdSchema.Type[] = [];
			for (const owner of owners)
				inventories.push(
					yield* modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							const created = yield* resolveSpaceInstanceFx({
								runtime,
								ownerItemId: owner.id,
								spaceUid: A.room,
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
					({ item, location }) => item.uid === U.tool && location.space === space,
				)!;
				yield* startActionLineFx({
					ownerItemId: actor.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1 * SimulationStepMs,
				});
			}
			const assigned = yield* readRuntimeFx();
			expect(assigned.currentSpace).toBe(home);
			expect(assigned.cheats.everEnabled).toBe(false);
			expect(assigned.atmosphereBySpace?.[room]).toMatchObject({
				atmosphereUid: A.warm,
				transition: {
					duration: 2,
				},
			});
			expect(assigned.atmosphereBySpace?.[inventories[0]!]?.atmosphereUid).toBe(A.warm);
			expect(assigned.atmosphereBySpace?.[inventories[1]!]).toBeUndefined();
			yield* settleFx(
				[
					selectionFn(A.cold),
				],
				inventories[1]!,
			);
			const originActor = assigned.items.find(({ location }) => location.space === room)!;
			yield* settleFx(
				[
					{
						type: "remove",
					},
				],
				room,
				room,
				originActor.id,
			);
			yield* settleFx(
				[
					{
						type: "space",
						space: {
							type: "space",
							spaceUid: A.room,
						},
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
							spaceUid: U.home,
						},
					},
				],
				room,
			);
			const saved = yield* readRuntimeFx();
			expect(saved.items.some(({ id }) => id === originActor.id)).toBe(false);
			const encoded = encodeSerakkiSaveFn({
				checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
				version: "1.0",
			});
			const decoded = yield* decodeSerakkiSaveFx(encoded);
			const restored = yield* fromStateFx({
				state: decoded.checkpoint.state,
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
				).toBe(space === inventories[1] ? A.cold : A.warm);
			expect(source.spaces.every(({ atmosphereUid }) => atmosphereUid === U.atmosphere)).toBe(
				true,
			);
			expect(saved.spaces).toEqual(assigned.spaces);
		}).pipe(
			useGameFx({
				config: source,
			}),
		),
	);
});

// Interruption starts from the prior target; authored duration and exact source identity survive hydration and rollback.
it("orders choices, replaces the running front from its prior target, preserves noops and rolls back failed tails", () => {
	const source = configFn();
	const config = prepareGameConfigFn(source);
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const before = yield* readRuntimeFx();
			const home = spaceIdFn(before, U.home);
			const room = spaceIdFn(before);
			const first = yield* settleFx(
				[
					selectionFn(A.warm),
					selectionFn(A.cold, 2),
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
				atmosphereUid: A.cold,
				transition: {
					fromAtmosphereUid: A.warm,
					duration: 2,
					elapsed: 0,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 10 * SimulationStepMs,
			});
			const midway = yield* readRuntimeFx();
			const store = yield* RuntimeStoreFx;
			const committed = yield* store.read;
			expect(
				(yield* settleFx([
					selectionFn(A.cold, 0),
				])).type,
			).toBe("success");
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
					},
				);
			yield* settleFx([
				selectionFn(A.warm, 4),
			]);
			const retargeted = yield* readRuntimeFx();
			expect(retargeted.atmosphereBySpace?.[room]).toEqual({
				atmosphereUid: A.warm,
				transition: {
					fromAtmosphereUid: A.cold,
					duration: 4,
					elapsed: 0,
				},
			});
			const completedPrior = {
				...midway,
				atmosphereBySpace: {
					...midway.atmosphereBySpace,
					[room]: {
						atmosphereUid: A.cold,
					},
				},
			};
			for (const x of [
				0,
				0.5,
				1,
			])
				expect(sampleFn(retargeted, x)).toEqual(sampleFn(completedPrior, x));
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 10 * SimulationStepMs,
			});
			const persisted = yield* readRuntimeFx();
			expect(persisted.atmosphereBySpace?.[room]?.transition).toEqual({
				fromAtmosphereUid: A.cold,
				duration: 4,
				elapsed: 0.375,
			});
			const restored = yield* fromStateFx({
				state: (yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						checkpoint: yield* store.readCheckpoint,
						version: "1.0",
					}),
				)).checkpoint.state,
			});
			expect(sampleFn(restored, 0.5)).toEqual(sampleFn(persisted, 0.5));
			const missingSource = structuredClone(
				fromRuntimeFn({
					runtime: persisted,
				}),
			);
			missingSource.atmosphereBySpace![room]!.transition!.fromAtmosphereUid = 999_001;
			expect(
				(yield* fromStateFx({
					state: missingSource,
				}).pipe(Effect.result))._tag,
			).toBe("Failure");
			const stable = yield* store.read;
			const blocked = yield* settleFx([
				selectionFn(A.cold),
				{
					type: "item",
					subject: "item",
					itemUid: U.tool,
					quantity: {
						min: 99,
						max: 99,
					},
					placement: "drop",
				},
			]);
			expect(blocked.type).toBe("block");
			expect(yield* store.read).toBe(stable);
			const invalid = yield* settleFx([
				selectionFn(999_002),
			]).pipe(Effect.result);
			expect(invalid._tag).toBe("Failure");
			expect(yield* store.read).toBe(stable);
		}).pipe(
			useGameFx({
				config: source,
			}),
		),
	);
});

// Reset preserves ordinary Item Outcome order, while destroyed rooms never revive.
it("keeps Item reset order and removes exact Inventory atmosphere state on destruction", () => {
	const source = configFn();
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const reset = {
				type: "space-reset" as const,
				spaceUid: A.room,
			};
			const initial = yield* readRuntimeFx();
			const room = spaceIdFn(initial);
			yield* settleFx(
				[
					selectionFn(A.cold),
					reset,
					selectionFn(A.warm),
				],
				room,
				room,
			);
			const stopped = yield* readRuntimeFx();
			expect(stopped.atmosphereBySpace?.[room]?.atmosphereUid).toBe(A.warm);
			yield* settleFx([
				reset,
				selectionFn(A.warm),
			]);
			expect((yield* readRuntimeFx()).atmosphereBySpace?.[room]?.atmosphereUid).toBe(A.warm);
			const owner = initial.items.find(({ item }) => item.uid === U.forge)!;
			const inventory = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const created = yield* resolveSpaceInstanceFx({
						runtime,
						ownerItemId: owner.id,
						spaceUid: A.room,
					});
					if (created === undefined) throw new Error("Missing Inventory owner");
					return [
						created.space,
						created.runtime,
					] as const;
				}),
			);
			yield* settleFx(
				[
					selectionFn(A.cold),
				],
				inventory,
			);
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const removed = yield* forceRemoveRuntimeItemFx({
						runtime,
						item: owner,
						origin: owner.location,
					});
					return [
						undefined,
						removed.runtime,
					] as const;
				}),
			);
			const destroyed = yield* readRuntimeFx();
			expect(destroyed.atmosphereBySpace?.[inventory]).toBeUndefined();
			expect(destroyed.spaces.find(({ id }) => id === inventory)).toBeUndefined();
			expect(
				(yield* settleFx(
					[
						selectionFn(A.warm),
					],
					inventory,
				)).type,
			).toBe("success");
			expect(yield* readRuntimeFx()).toBe(destroyed);
			const resetGlobal = yield* resetSpaceRuntimeFx({
				runtime: destroyed,
				space: room,
				spaceUid: U.home,
			});
			expect(resetGlobal.runtime.atmosphereBySpace?.[room]).toBeUndefined();
			expect(resetGlobal.runtime.spaces.find(({ id }) => id === room)?.activeDef).toBe(
				U.home,
			);
			const successor = resetGlobal.runtime.items.find(
				({ item, location }) => item.uid === U.forge && location.space === room,
			)!;
			expect(successor.id).not.toBe(owner.id);
			const recreated = yield* resolveSpaceInstanceFx({
				runtime: resetGlobal.runtime,
				ownerItemId: successor.id,
				spaceUid: A.room,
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
