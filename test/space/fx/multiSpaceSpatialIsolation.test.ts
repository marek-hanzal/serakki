import { Effect } from "effect";
import { expect, it } from "vitest";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";
import { inventoryCheckpointFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import {
	multiSpaceTestConfig,
	MultiSpaceTestUids as M,
} from "~test/space/support/multiSpaceTestConfig";

it("rejects occupied cross-space drops with or without a matching interaction rule", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const state = inventoryStateFn([]);
				state.spaces = [
					{
						id: 1,
						ownerId: 0,
						creatingDef: M.home,
						activeDef: M.home,
					},
					{
						id: 2,
						ownerId: 0,
						creatingDef: M.remote,
						activeDef: M.remote,
					},
				];
				state.items = [
					{
						id: 3,
						revision: 4,
						itemUid: M.log,
						location: {
							space: 1,
							position: {
								x: 0,
								y: 0,
							},
						},
					},
					{
						id: 5,
						revision: 6,
						itemUid: M.blocker,
						location: {
							space: 2,
							position: {
								x: 1,
								y: 0,
							},
						},
					},
					{
						id: 7,
						revision: 8,
						itemUid: M.interactionSource,
						location: {
							space: 1,
							position: {
								x: 2,
								y: 0,
							},
						},
					},
					{
						id: 9,
						revision: 10,
						itemUid: M.interactionTarget,
						location: {
							space: 2,
							position: {
								x: 2,
								y: 0,
							},
						},
					},
				];
				const fixture = yield* createInventoryExecutionFx(
					multiSpaceTestConfig,
					inventoryCheckpointFn(state),
				);
				const before = yield* fixture.checkpointFx;
				for (const [source, target] of [
					[
						3,
						5,
					],
					[
						7,
						9,
					],
				] as const) {
					const result = yield* fixture.interactFx(source, target);
					expect(result).toMatchObject({
						op: "interaction.execute",
						value: {
							kind: "reject",
							reason: "invalid-target",
						},
					});
				}
				expect(yield* fixture.checkpointFx).toEqual(before);
			}),
		),
	);
});
