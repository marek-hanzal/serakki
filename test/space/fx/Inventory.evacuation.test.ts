import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it("coalesces simultaneous owner destruction and lets a later explicit destination win over evacuation", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				config.items[U.warehouse]!.interactions = [
					{
						uid: 301,
						on: "apply",
						selector: {
							type: "any",
						},
						dragged: {
							type: "sequence",
							outcome: [
								{
									type: "remove",
								},
							],
						},
						receiver: {
							type: "sequence",
							outcome: [
								{
									type: "remove",
								},
								{
									type: "space",
									space: {
										type: "space",
										spaceUid: U.initial,
									},
								},
							],
						},
					},
				];
				const fixture = yield* createInventoryExecutionFx(config);
				yield* fixture.enterFx(4);
				const viewed = yield* fixture.enterFx(2);
				yield* fixture.interactFx(2, 4);
				const after = yield* fixture.stateFx;
				const destination = after.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.initial,
				)!;
				expect(after.currentSpace).toBe(destination.id);
				expect(after.spaces).toEqual([
					inventoryCheckpointFn().state.spaces[0],
					destination,
				]);
				expect(yield* fixture.navigationFx).toEqual([
					{
						type: "current-space:changed",
						previousSpace: viewed.currentSpace,
						currentSpace: destination.id,
						destroyedSpaceUid: U.room,
					},
				]);
			}),
		),
	);
});
it("does not call an explicit departure followed by offscreen destruction an evacuation", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				const line = config.items[U.warehouse]!.production!.lines[0]!;
				config.items[U.warehouse]!.production!.lines.push({
					...line,
					uid: 301,
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: U.initial,
								},
							},
							{
								type: "remove",
							},
						],
					},
				});
				const fixture = yield* createInventoryExecutionFx(config);
				const viewed = yield* fixture.enterFx(2);
				const after = yield* fixture.completeLineFx(2, 301);
				const destination = after.spaces.find(
					({ creatingDef }) => creatingDef === U.initial,
				)!;
				expect(after.currentSpace).toBe(destination.id);
				expect(after.spaces.some(({ id }) => id === viewed.currentSpace)).toBe(false);
				expect(yield* fixture.navigationFx).toEqual([
					{
						type: "current-space:changed",
						previousSpace: viewed.currentSpace,
						currentSpace: destination.id,
					},
				]);
			}),
		),
	);
});
it("rolls back evacuation, destroyed rooms and their facts when a later output cannot fit", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				const line = config.items[U.warehouse]!.production!.lines[0]!;
				config.items[U.warehouse]!.production!.lines.push({
					...line,
					uid: 301,
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "remove",
							},
							{
								type: "item",
								subject: "item",
								itemUid: U.token,
								quantity: {
									min: 99,
									max: 99,
								},
								placement: "drop",
							},
						],
					},
				});
				const fixture = yield* createInventoryExecutionFx(config);
				yield* fixture.enterFx(2);
				yield* fixture.startFx(2, 301);
				const before = yield* fixture.checkpointFx;
				yield* fixture.advanceFx(1);
				const after = yield* fixture.checkpointFx;
				expect(after.state.items).toEqual(before.state.items);
				expect(after.state.spaces).toEqual(before.state.spaces);
				expect(after.state.currentSpace).toBe(before.state.currentSpace);
				expect(after.state.previousSpace).toBe(before.state.previousSpace);
				expect(after.state.jobs).toEqual(before.state.jobs);
				expect(after.random).toEqual(before.random);
				expect(yield* fixture.navigationFx).toEqual([]);
			}),
		),
	);
});
it("propagates evacuation from a reset that destroys the viewed nested room, while retaining the reset identity", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createInventoryExecutionFx();
				const viewed = yield* fixture.enterFx(2);
				yield* fixture.commandFx({
					op: "studio.resetSpace",
					payload: {
						space: 1,
						spaceUid: U.room7,
					},
				});
				const after = yield* fixture.stateFx;
				expect(after.currentSpace).toBe(1);
				expect(after.spaces).toEqual([
					{
						id: 1,
						ownerId: 0,
						creatingDef: U.home,
						activeDef: U.room7,
					},
				]);
				expect(yield* fixture.navigationFx).toEqual([
					{
						type: "current-space:changed",
						previousSpace: viewed.currentSpace,
						currentSpace: 1,
						destroyedSpaceUid: U.room,
					},
				]);
			}),
		),
	);
});
