import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { SpaceProbe } from "../constant/SpaceProbe";

/** Reads actual recipe admission on the off-screen Board before and after its reset transaction. */
export const verifySpaceFx = (
	session: Session,
	state: CheckpointSchema.Type["state"],
	activeDef: typeof Uids.reachBoard | typeof Uids.compactBoard,
) =>
	Effect.sync(() => {
		const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.reachBoard);
		assert.ok(board && board.activeDef === activeDef && board.id !== state.currentSpace);
		const marker = state.items.find(
			({ itemUid, location }) => itemUid === Uids.resetMarker && location.space === board.id,
		);
		assert.ok(marker, "The tested Board needs its original or freshly placed marker.");
		const result = session.readFn({
			op: "production.status",
			payload: {
				ownerItemId: marker.id,
			},
		});
		assert.equal(result.op, "production.status");
		const status = result.value.value;
		assert.equal(status.ownerItemId, marker.id);
		assert.equal(status.itemUid, Uids.resetMarker);
		assert.deepEqual(status.location, marker.location);
		assert.deepEqual(status.jobs, []);
		assert.deepEqual(
			status.lines.map(({ productionUid, enabled, ruleBlockers, start }) => ({
				productionUid,
				enabled,
				ruleBlockers,
				start,
			})),
			SpaceProbe.map(({ spaceUid, conditionUid, lineUid }) => {
				const enabled = spaceUid === activeDef;
				const blockers = enabled
					? []
					: [
							{
								type: "availability-unmet",
								conditionUid,
								ruleIndex: 0,
							},
						];
				return {
					productionUid: lineUid,
					enabled,
					ruleBlockers: blockers,
					start: {
						allowed: enabled,
						blockers,
					},
				};
			}),
			"The matching active layout must allow exactly its own recipe.",
		);
	});
