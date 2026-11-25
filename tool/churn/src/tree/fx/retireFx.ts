import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

/** Destroys some roots directly and resets the warehouses to retire the rest. */
export const retireFx = (
	session: Session,
	current: CheckpointSchema.Type,
	initial: CheckpointSchema.Type,
) =>
	Effect.sync(() => {
		const globals = initial.state.spaces.filter(
			({ creatingDef }) => creatingDef >= Uids.firstGlobal,
		);
		const globalIds = new Set(globals.map(({ id }) => id));
		const roots = current.state.items.filter(
			({ itemUid, location }) => itemUid === Uids.holder && globalIds.has(location.space),
		);
		let removals = 0;
		let selected: number | undefined;
		for (const [index, root] of roots.entries()) {
			if (index % 2 !== 0) continue;
			if (selected !== root.location.space) {
				selected = root.location.space;
				session.selectFn(selected);
			}
			session.removeFn(root);
			removals++;
		}
		const reset = initial.state.spaces.filter(
			({ creatingDef }) =>
				creatingDef >= Uids.firstGlobal ||
				creatingDef === Uids.sink ||
				creatingDef === Uids.coverageBoard ||
				creatingDef === Uids.reachBoard,
		);
		for (const space of reset) session.resetFn(space);
		session.selectFn(initial.state.currentSpace);
		const checkpoint = session.observeFn();
		assert.deepEqual(checkpoint.state.spaces, initial.state.spaces);
		assert.deepEqual(checkpoint.state.jobs, []);
		assert.equal(Object.keys(checkpoint.state.atmosphereBySpace ?? {}).length, 0);
		const [plug] = checkpoint.state.items;
		assert.ok(plug && checkpoint.state.items.length === 1 && plug.itemUid === Uids.plug);
		assert.equal(plug.location.space, initial.state.items[0]?.location.space);
		return {
			checkpoint,
			removals,
			resets: reset.length,
			discarded: current.state.jobs.length,
		};
	});
