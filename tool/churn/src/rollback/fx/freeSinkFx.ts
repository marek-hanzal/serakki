import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { groupItemsFn } from "../../board/fn/groupItemsFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type State = CheckpointSchema.Type["state"];

/** Probes real grid lookups and moves the sink plug into a cell the committed reset will clear. */
export const freeSinkFx = (
	session: Session,
	state: State,
	boards: ReadonlySet<number>,
	world: ScenarioSchema.Type["world"],
) =>
	Effect.sync(() => {
		const plug = state.items.find(({ itemUid }) => itemUid === Uids.plug);
		assert.ok(plug);
		let probes = 0;
		const [destination] = boards;
		if (destination !== undefined) {
			const bySpace = groupItemsFn(state.items);
			for (const space of boards) {
				const holders = (bySpace.get(space) ?? []).filter(({ itemUid }) => itemUid === Uids.holder);
				assert.equal(holders.length, world.rootsPerGlobal);
				for (const holder of holders) {
					session.expectOccupiedFn(plug.id, holder.location);
					probes++;
				}
			}
			// A far vacant cell also proves the restored dimensions and successful cross-Board placement.
			const occupied = new Set(
				(bySpace.get(destination) ?? []).map(
					({ location: { position } }) => position.y * world.width + position.x,
				),
			);
			let cell = world.width * world.height - 1;
			while (occupied.has(cell)) cell--;
			if (cell >= 0) {
				session.moveFn(plug, {
					space: destination,
					position: {
						x: cell % world.width,
						y: Math.floor(cell / world.width),
					},
				});
				return {
					plugId: plug.id,
					probes,
				};
			}
		}
		session.selectFn(plug.location.space);
		session.removeFn(plug);
		session.selectFn(state.currentSpace);
		return {
			plugId: plug.id,
			probes,
		};
	});
