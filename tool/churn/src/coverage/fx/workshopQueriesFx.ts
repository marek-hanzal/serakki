import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];

/** Independently reads the workshop's live, swapped and retired identities through SKB3. */
export const workshopQueriesFx = (session: Session) =>
	Effect.sync(() => {
		/** Live inspection exposes a real hold while the saved row omits its token. */
		const heldFn = (item: Item, job: State["jobs"][number]) => {
			const reply = session.readFn({
				op: "state.inspect",
				payload: {
					focus: {
						kind: "item",
						itemId: item.id,
					},
				},
			});
			assert.ok(reply.op === "state.inspect" && reply.value.value.kind === "item");
			const { selectedItem, jobs, inventoryRootItems, ownedInventorySpaces } =
				reply.value.value.value;
			const { itemHoldId, ...saved } = selectedItem;
			assert.ok(itemHoldId !== undefined && itemHoldId > 0);
			assert.deepEqual(saved, item);
			assert.deepEqual(jobs, [
				job,
			]);
			assert.deepEqual(inventoryRootItems, []);
			assert.deepEqual(ownedInventorySpaces, []);
		};

		/** The direct Board query projects the swapped positions and progress from the surviving Job. */
		const swappedFn = (source: Item, target: Item, job: State["jobs"][number]) => {
			const reply = session.readFn({
				op: "board.read",
				payload: {
					space: source.location.space,
				},
			});
			assert.ok(reply.op === "board.read" && reply.value.value.kind === "ready");
			const { board } = reply.value.value;
			assert.equal(board.space, source.location.space);
			assert.equal(board.spaceUid, Uids.holdBoard);
			assert.deepEqual(
				board.actors.map(({ id, itemUid, position, jobProgress }) => ({
					id,
					itemUid,
					position,
					jobProgress,
				})),
				[
					{
						id: source.id,
						itemUid: source.itemUid,
						position: source.location.position,
						jobProgress: {
							remainingMs: job.remainingMs,
							durationMs: job.durationMs,
						},
					},
					{
						id: target.id,
						itemUid: target.itemUid,
						position: target.location.position,
						jobProgress: undefined,
					},
				],
			);
		};

		/** The Board contains a fresh Item while querying the retired identities returns them as missing. */
		const reusedFn = (
			replacement: Item,
			{
				sourceId,
				targetId,
				otherBoardItem,
			}: {
				sourceId: number;
				targetId: number;
				otherBoardItem: number;
			},
		) => {
			const space = replacement.location.space;
			const layout = session.readFn({
				op: "board.layout",
				payload: {
					space,
				},
			});
			assert.ok(layout.op === "board.layout");
			assert.deepEqual(layout.value.value, {
				kind: "ready",
				space,
				spaceUid: Uids.holdBoard,
				current: false,
				width: 3,
				height: 1,
				mask: [],
				items: [
					{
						itemId: replacement.id,
						itemUid: replacement.itemUid,
						title: "Movable workshop",
						position: replacement.location.position,
					},
				],
			});
			const exact = session.readFn({
				op: "item.instances",
				payload: {
					space,
					itemIds: [
						targetId,
						otherBoardItem,
						replacement.id,
						sourceId,
						targetId,
						replacement.id,
					],
				},
			});
			assert.ok(exact.op === "item.instances");
			assert.deepEqual(exact.value.value, {
				instances: [
					{
						itemId: replacement.id,
						itemUid: replacement.itemUid,
						revision: replacement.revision,
						title: "Movable workshop",
						location: replacement.location,
						schedule: replacement.schedule,
					},
				],
				missingItemIds: [
					targetId,
					sourceId,
				],
			});
			const retired = session.readFn({
				op: "state.inspect",
				payload: {
					focus: {
						kind: "item",
						itemId: sourceId,
					},
				},
			});
			assert.ok(retired.op === "state.inspect");
			assert.deepEqual(retired.value.value, {
				kind: "not-found",
			});
		};
		return {
			heldFn,
			swappedFn,
			reusedFn,
		} as const;
	});
