import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { groupItemsFn } from "../../board/fn/groupItemsFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

const outputUids = new Set<number>([
	Uids.billet,
	Uids.shipment,
	Uids.finished,
]);

/** Passes one empty cell through all actual outputs, then recreates half in their freed cells. */
export const recycleFx = (
	session: Session,
	world: ScenarioSchema.Type["world"],
	state: CheckpointSchema.Type["state"],
) =>
	Effect.sync(() => {
		const { width, height } = world;
		const warehouse = state.spaces.find(({ creatingDef }) => creatingDef >= Uids.firstGlobal);
		assert.ok(warehouse);
		const occupied = new Set(
			state.items
				.filter(({ location }) => location.space === warehouse.id)
				.map(({ location }) => location.position.y * width + location.position.x),
		);
		let empty = 0;
		while (occupied.has(empty)) empty++;
		assert.ok(empty < width * height, "Relocation needs one actual empty cell.");
		let hole = {
			space: warehouse.id,
			position: {
				x: empty % width,
				y: Math.floor(empty / width),
			},
		};
		const destinationById = new Map<number, BoardLocationSchema.Type>();
		let crossSpace = 0;
		for (const item of state.items) {
			if (!outputUids.has(item.itemUid)) continue;
			session.moveFn(item, hole);
			destinationById.set(item.id, hole);
			if (item.location.space !== hole.space) crossSpace++;
			hole = item.location;
		}
		const moved = session.observeFn();
		const outputs = moved.state.items.filter(({ itemUid }) => outputUids.has(itemUid));
		assert.equal(outputs.length, destinationById.size);
		let recycled = 0;
		for (const item of outputs) assert.deepEqual(item.location, destinationById.get(item.id));
		// Player removal requires the active Board even with an exact reference.
		for (const [space, items] of groupItemsFn(outputs.filter((_, index) => index % 2 === 0))) {
			session.selectFn(space);
			for (const item of items) {
				session.removeFn(item);
				const fresh = session.spawnFn(item.itemUid, item.location);
				assert.ok(
					fresh.id > moved.identityCursor,
					"Reusing a cell must issue a fresh Item identity.",
				);
				recycled++;
			}
		}
		session.selectFn(state.currentSpace);
		return {
			relocations: outputs.length,
			crossSpace,
			recycled,
		};
	});
