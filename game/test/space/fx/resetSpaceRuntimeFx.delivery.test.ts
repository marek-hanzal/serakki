import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it("preserves independent local Board materials after a transported producer is erased in another Space", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn(),
					state = inventoryStateFn();
				const line = config.items[U.warehouse]!.production!.lines[0]!;
				config.items[U.warehouse]!.production!.lines.push({
					...line,
					uid: 301,
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: {
									type: "space",
									spaceUid: U.initial,
								},
							},
						],
					},
				});
				state.spaces.push({
					id: 8,
					ownerId: 0,
					creatingDef: U.room9,
					activeDef: U.room9,
				});
				state.items.push(
					{
						id: 9,
						revision: 10,
						itemUid: U.token,
						location: {
							space: 1,
							position: {
								x: 3,
								y: 0,
							},
						},
					},
					{
						id: 11,
						revision: 12,
						itemUid: U.token,
						location: {
							space: 1,
							position: {
								x: 4,
								y: 0,
							},
						},
					},
					{
						id: 13,
						revision: 14,
						itemUid: U.token,
						location: {
							space: 8,
							position: {
								x: 0,
								y: 0,
							},
						},
					},
				);
				const fixture = yield* createInventoryExecutionFx(
					config,
					inventoryCheckpointFn(state),
				);
				const before = yield* fixture.stateFx;
				yield* fixture.completeLineFx(2, 301);
				const transported = yield* fixture.stateFx;
				const room = transported.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.initial,
				)!;
				expect(transported.items.find(({ id }) => id === 2)?.location.space).toBe(room.id);
				yield* fixture.commandFx({
					op: "studio.resetSpace",
					payload: {
						space: room.id,
						spaceUid: U.empty,
					},
				});
				const after = yield* fixture.stateFx;
				expect(after.items.some(({ id }) => id === 2)).toBe(false);
				for (const id of [
					4,
					6,
					9,
					11,
					13,
				]) {
					expect(transported.items.find((item) => item.id === id)).toEqual(
						before.items.find((item) => item.id === id),
					);
					expect(after.items.find((item) => item.id === id)).toEqual(
						before.items.find((item) => item.id === id),
					);
				}
			}),
		),
	);
});
