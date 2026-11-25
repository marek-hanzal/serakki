import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { groupItemsFn } from "../../board/fn/groupItemsFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type Item = CheckpointSchema.Type["state"]["items"][number];
type Lane = {
	walker: Item;
	target: Item;
};
type Room = {
	id: number;
	bornTick: number;
	lanes: Lane[];
};

/** Each holder opens one real Inventory. Its lanes walk on the first Tick and merge on the second. */
export const growFx = (session: Session, world: ScenarioSchema.Type["world"]) =>
	Effect.sync(() => {
		let frontier: Item[] = [];
		const opening = new Map<number, Item>();
		const seen = new Set<number>();
		const rooms: Room[] = [];
		return {
			seedFn: ({ identityCursor, state }: CheckpointSchema.Type) => {
				frontier = [];
				opening.clear();
				seen.clear();
				rooms.length = 0;
				for (const { id, ownerId, creatingDef } of state.spaces) {
					assert.equal(ownerId, 0);
					seen.add(id);
					if (creatingDef < Uids.firstGlobal) continue;
					for (let cell = 0; cell < world.rootsPerGlobal; cell++) {
						const item = session.spawnFn(Uids.holder, {
							space: id,
							position: {
								x: cell % world.width,
								y: Math.floor(cell / world.width),
							},
						});
						assert.ok(item.id > identityCursor, "A recycled slot needs a fresh identity.");
						frontier.push(item);
					}
				}
				assert.equal(frontier.length, world.globalSpaces * world.rootsPerGlobal);
			},
			openFn: () => {
				assert.ok(frontier.length > 0);
				for (const item of frontier) {
					session.startJobFn(item.id, Uids.open);
					opening.set(item.id, item);
				}
				frontier = [];
			},
			observeFn: ({ state }: CheckpointSchema.Type, tick: number) => {
				assert.equal(state.spaces.length, seen.size + opening.size);
				const byId = new Map(
					state.items.map((item) => [
						item.id,
						item,
					]),
				);
				const bySpace = groupItemsFn(state.items);
				const inventories = opening.size;
				for (const space of state.spaces) {
					if (seen.has(space.id)) continue;
					const owner = opening.get(space.ownerId);
					assert.ok(owner, "Each new Inventory belongs to an opening Job's exact owner.");
					assert.deepEqual(byId.get(owner.id)?.location, owner.location);
					assert.equal(space.creatingDef, Uids.inventory);
					assert.equal(space.activeDef, Uids.inventory);
					const occupants = bySpace.get(space.id) ?? [];
					const holders = occupants.filter(({ itemUid }) => itemUid === Uids.holder);
					const [holder] = holders;
					assert.ok(holder && holders.length === 1);
					frontier.push(holder);
					const lanes: Lane[] = [];
					for (let index = 0; index < world.movePairs; index++) {
						const y = index * 3;
						const walker = occupants.find(
							({ itemUid, location }) => itemUid === Uids.walker && location.position.y === y,
						);
						const target = occupants.find(
							({ itemUid, location }) => itemUid === Uids.target && location.position.y === y,
						);
						assert.ok(walker && target);
						assert.equal(walker.location.position.x, 0);
						assert.equal(target.location.position.x, 2);
						lanes.push({
							walker,
							target,
						});
					}
					rooms.push({
						id: space.id,
						bornTick: tick,
						lanes,
					});
					seen.add(space.id);
					opening.delete(owner.id);
				}
				assert.equal(opening.size, 0);
				let moves = 0;
				let merges = 0;
				for (const { id, bornTick, lanes } of rooms) {
					const age = tick - bornTick;
					if (age === 1) {
						for (const { walker, target } of lanes) {
							const moved = byId.get(walker.id);
							assert.ok(moved && moved.revision > walker.revision);
							assert.equal(moved.location.space, id);
							const { x, y } = moved.location.position;
							assert.equal(
								Math.max(
									Math.abs(x - walker.location.position.x),
									Math.abs(y - walker.location.position.y),
								),
								1,
							);
							assert.equal(Math.max(Math.abs(x - 2), Math.abs(y - target.location.position.y)), 1);
							assert.deepEqual(byId.get(target.id)?.location, target.location);
							moves++;
						}
					}
					if (age === 2) {
						const merged = (bySpace.get(id) ?? []).filter(({ itemUid }) => itemUid === Uids.merged);
						assert.equal(merged.length, lanes.length);
						for (const { walker, target } of lanes) {
							assert.ok(!byId.has(walker.id) && !byId.has(target.id));
							assert.ok(
								merged.some(
									({ id, location }) =>
										id > target.id &&
										location.position.y === target.location.position.y &&
										location.position.x === 2,
								),
								"Move contact must replace the receiver at its exact cell.",
							);
							merges++;
						}
					}
				}
				return {
					inventories,
					moves,
					merges,
				};
			},
		};
	});
