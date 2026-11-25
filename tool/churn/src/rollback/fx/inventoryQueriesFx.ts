import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";

type State = CheckpointSchema.Type["state"];

/** Reads the same Inventory through the refusal that restores it and the retry that removes it. */
export const inventoryQueriesFx = (session: Session) =>
	Effect.sync(() => {
		/** A live diagnostic read must see the entire restored subtree and its Jobs after the refusal. */
		const inspectFn = (state: State, rootItemId: number, ownedSpaces: ReadonlySet<number>) => {
			const selectedItem = state.items.find(({ id }) => id === rootItemId);
			assert.ok(selectedItem);
			const inventoryRootItems = state.items.filter(({ location }) =>
				ownedSpaces.has(location.space),
			);
			const owners = new Set(inventoryRootItems.map(({ id }) => id));
			owners.add(rootItemId);
			const ownedInventorySpaces = state.spaces
				.filter(({ id }) => ownedSpaces.has(id))
				.map((space) => ({
					ownerItemId: space.ownerId,
					spaceUid: space.creatingDef,
					space: space.id,
					activeSpaceUid: space.activeDef,
				}));
			const reply = session.readFn({
				op: "state.inspect",
				payload: {
					focus: {
						kind: "item",
						itemId: rootItemId,
					},
				},
			});
			assert.ok(reply.op === "state.inspect");
			assert.deepEqual(reply.value.value, {
				kind: "item",
				value: {
					selectedItem,
					inventoryRootItems,
					ownedInventorySpaces,
					jobs: state.jobs.filter(({ ownerItemId }) => owners.has(ownerItemId)),
				},
			});
		};

		/** A previously mounted Inventory must disappear from both Board queries after the retry. */
		const retiredFn = (space: number) => {
			const board = session.readFn({
				op: "board.read",
				payload: {
					space,
				},
			});
			assert.ok(board.op === "board.read");
			assert.deepEqual(board.value.value, {
				kind: "not-found",
			});
			const layout = session.readFn({
				op: "board.layout",
				payload: {
					space,
				},
			});
			assert.ok(layout.op === "board.layout");
			assert.deepEqual(layout.value.value, {
				kind: "not-found",
				space,
			});
		};
		return {
			inspectFn,
			retiredFn,
		} as const;
	});
