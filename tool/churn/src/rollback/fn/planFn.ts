import assert from "node:assert/strict";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { groupItemsFn } from "../../board/fn/groupItemsFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { Uids } from "../../world/constant/Uids";

/** Reserves the last warehouse for the original Inventory case and marks the full reset subtrees. */
export const planFn = (
	state: CheckpointSchema.Type["state"],
	{ world, rollbackBoards }: ScenarioSchema.Type,
) => {
	const origin = state.spaces.find(
		({ creatingDef }) => creatingDef === Uids.firstGlobal + world.globalSpaces - 1,
	);
	assert.ok(origin);
	const byOwner = new Map(
		state.spaces
			.filter(({ ownerId }) => ownerId !== 0)
			.map((space) => [
				space.ownerId,
				space,
			]),
	);
	const bySpace = groupItemsFn(state.items);
	let viewed = origin.id;
	let rootItemId = 0;
	const rootInventorySpaces = new Set<number>();
	for (let depth = 0; depth < world.inventoryDepth; depth++) {
		const holder = bySpace
			.get(viewed)
			?.findLast(({ id, itemUid }) => itemUid === Uids.holder && byOwner.has(id));
		assert.ok(holder);
		const next = byOwner.get(holder.id);
		assert.ok(next);
		if (depth === 0) rootItemId = holder.id;
		viewed = next.id;
		rootInventorySpaces.add(viewed);
	}
	const warehouses = new Set(
		state.spaces
			.filter(
				({ creatingDef }) =>
					creatingDef >= Uids.firstGlobal && creatingDef < Uids.firstGlobal + rollbackBoards,
			)
			.map(({ id }) => id),
	);
	assert.equal(warehouses.size, rollbackBoards);
	const reachBoard = state.spaces.find(({ creatingDef }) => creatingDef === Uids.reachBoard);
	assert.ok(reachBoard);
	const boards = new Set([
		...warehouses,
		reachBoard.id,
	]);
	const retiredSpaces = new Set(rootInventorySpaces);
	const pending = [
		...boards,
	];
	for (const parent of pending) {
		for (const item of bySpace.get(parent) ?? []) {
			const owned = byOwner.get(item.id);
			if (!owned) continue;
			assert.ok(!retiredSpaces.has(owned.id));
			retiredSpaces.add(owned.id);
			pending.push(owned.id);
		}
	}
	return {
		viewed,
		rootItemId,
		rootInventorySpaces,
		retiredSpaces,
		boards,
		warehouses,
		reachBoard: reachBoard.id,
	};
};
