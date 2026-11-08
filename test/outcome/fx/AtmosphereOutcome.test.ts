import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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
import { home, room, configFn, selectionFn, settleFx } from "./AtmosphereOutcome.test/fixture";

// Authored Production binds the physical room, independent of the viewed room and shared definition.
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
				yield* startActionLineFx({
					ownerItemId: actor.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1 * BackgroundSimulationWindowMs,
				});
			}
			const assigned = yield* readRuntimeFx();
			expect(assigned.currentSpace).toBe(home);
			expect(assigned.cheats.everEnabled).toBe(false);
			expect(assigned.atmosphereBySpace?.[room]).toMatchObject({
				atmosphereUid: "warm",
				transition: {
					duration: 2,
				},
			});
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
							spaceUid: "room",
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
							spaceUid: "home",
						},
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

// Interruption starts from the prior target; authored duration and exact source identity survive hydration and rollback.
it("orders choices, replaces the running front from its prior target, preserves noops and rolls back failed tails", () => {
	const source = configFn();
	const config = prepareGameConfigFn(source);
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const before = yield* readRuntimeFx();
			const first = yield* settleFx(
				[
					selectionFn("warm"),
					selectionFn("cold", 2),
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
					fromAtmosphereUid: "warm",
					duration: 2,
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
					selectionFn("cold", 0),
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
				selectionFn("warm", 4),
			]);
			const retargeted = yield* readRuntimeFx();
			expect(retargeted.atmosphereBySpace?.[room]).toEqual({
				atmosphereUid: "warm",
				transition: {
					fromAtmosphereUid: "cold",
					duration: 4,
					elapsed: 0,
				},
			});
			const completedPrior = {
				...midway,
				atmosphereBySpace: {
					...midway.atmosphereBySpace,
					[room]: {
						atmosphereUid: "cold",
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
				elapsedMs: 10 * BackgroundSimulationWindowMs,
			});
			const persisted = yield* readRuntimeFx();
			expect(persisted.atmosphereBySpace?.[room]?.transition).toEqual({
				fromAtmosphereUid: "cold",
				duration: 4,
				elapsed: 0.375,
			});
			const restored = yield* fromStateFx({
				state: (yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						state: fromRuntimeFn({
							runtime: persisted,
						}),
						version: "1.0",
					}),
				)).state,
			});
			expect(sampleFn(restored, 0.5)).toEqual(sampleFn(persisted, 0.5));
			const missingSource = structuredClone(
				fromRuntimeFn({
					runtime: persisted,
				}),
			);
			missingSource.atmosphereBySpace![room]!.transition!.fromAtmosphereUid =
				"missing-source";
			expect(
				(yield* fromStateFx({
					state: missingSource,
				}).pipe(Effect.result))._tag,
			).toBe("Failure");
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
				},
			]);
			expect(blocked.type).toBe("block");
			expect(yield* store.read).toBe(stable);
			const invalid = yield* settleFx([
				selectionFn("missing"),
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
				spaceUid: "room",
			};
			const initial = yield* readRuntimeFx();
			yield* settleFx(
				[
					selectionFn("cold"),
					reset,
					selectionFn("warm"),
				],
				room,
				room,
			);
			const stopped = yield* readRuntimeFx();
			expect(stopped.atmosphereBySpace?.[room]?.atmosphereUid).toBe("warm");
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
			).toBe("success");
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
