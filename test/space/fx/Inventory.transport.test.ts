import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
	enterInventoryFx,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

describe("Inventory transport", () => {
	it("sends interacted items into a room that an outcome created first", () => {
		const checkpoint = inventoryCheckpointFn();
		const owner = checkpoint.state.items[0]!;
		const cargo = checkpoint.state.items[2]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const entered = yield* enterInventoryFx(owner.id);
				yield* applyReceiveInventoryItemsFx(cargo.id, owner.id);
				return {
					entered,
					transported: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: inventoryTestConfigFn(),
					checkpoint,
				}),
			),
		);
		const room = result.entered.currentSpace;
		expect(
			result.transported.spaces.find(
				({ ownerId, creatingDef }) => ownerId === owner.id && creatingDef === U.room,
			)?.id,
		).toBe(room);
		expect(
			result.transported.items.find((item) => item.id === cargo.id)?.location,
		).toMatchObject({
			space: room,
		});
		expect(result.transported.spaces).toEqual([
			checkpoint.state.spaces[0],
			{
				id: room,
				ownerId: owner.id,
				creatingDef: U.room,
				activeDef: U.room,
			},
		]);
	});

	it("keeps transport separate when the interaction references another template", () => {
		const config = inventoryTestConfigFn();
		const hiddenRoomUid = 28;
		config.spaces.push({
			...structuredClone(config.spaces[0]!),
			uid: hiddenRoomUid,
		});
		const interaction = config.items[U.warehouse]!.interactions![0]!;
		const drop = readOutcomeRollsFn(readOutcomeSetsFn(interaction.dragged)?.[0])[0].outcome[0];
		if (drop?.type !== "item") throw new Error("Expected a Drop");
		const destination = drop.destination;
		if (typeof destination !== "object" || destination.type !== "inventory")
			throw new Error("Expected an Inventory interaction destination");
		destination.spaceUid = hiddenRoomUid;
		const checkpoint = inventoryCheckpointFn();
		const owner = checkpoint.state.items[0]!;
		const cargo = checkpoint.state.items[2]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const entered = yield* enterInventoryFx(owner.id);
				yield* applyReceiveInventoryItemsFx(cargo.id, owner.id);
				return {
					entered,
					transported: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		const visibleRoom = result.entered.currentSpace;
		const hiddenRoom = readSpaceInstanceIdFn({
			spaces: result.transported.spaces,
			spaceUid: hiddenRoomUid,
			ownerItemId: owner.id,
		});
		expect(hiddenRoom).toBeDefined();
		expect(hiddenRoom).not.toBe(visibleRoom);
		expect(
			result.transported.items.find((item) => item.id === cargo.id)?.location,
		).toMatchObject({
			space: hiddenRoom,
		});
		expect(result.transported.currentSpace).toBe(visibleRoom);
		expect(result.transported.spaces).toEqual([
			checkpoint.state.spaces[0],
			{
				id: visibleRoom,
				ownerId: owner.id,
				creatingDef: U.room,
				activeDef: U.room,
			},
			{
				id: hiddenRoom,
				ownerId: owner.id,
				creatingDef: hiddenRoomUid,
				activeDef: hiddenRoomUid,
			},
		]);
	});

	it("drops near the occupied center of a new template room and shares it with subsequent navigation", () => {
		const config = inventoryTestConfigFn();
		config.spaces[0]!.width = 5;
		config.spaces[0]!.height = 3;
		config.spaces[0]!.board[0]!.x = 2;
		config.spaces[0]!.board[0]!.y = 1;
		const checkpoint = inventoryCheckpointFn();
		const owner = checkpoint.state.items[0]!;
		const cargo = checkpoint.state.items[2]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* applyReceiveInventoryItemsFx(cargo.id, owner.id);
				const transported = yield* readRuntimeFx();
				const entered = yield* enterInventoryFx(owner.id);
				return {
					transported,
					entered,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		const room = readSpaceInstanceIdFn({
			spaces: result.transported.spaces,
			spaceUid: U.room,
			ownerItemId: owner.id,
		});
		expect(room).toBeDefined();
		expect(result.transported.currentSpace).toBe(checkpoint.state.currentSpace);
		expect(result.transported.previousSpace).toBeUndefined();
		expect(result.transported.items.find((item) => item.id === cargo.id)?.location).toEqual({
			space: room,
			position: {
				x: 2,
				y: 0,
			},
		});
		expect(result.entered.currentSpace).toBe(room);
		expect(result.entered.items.map((item) => item.id)).toEqual(
			result.transported.items.map((item) => item.id),
		);
	});

	it("rolls back Inventory creation, owner binding and transport when enabled cells are full", () => {
		const config = inventoryTestConfigFn();
		config.spaces[0]!.mask = [
			{
				x: 1,
				y: 0,
			},
		];
		const checkpoint = inventoryCheckpointFn();
		const owner = checkpoint.state.items[0]!;
		const cargo = checkpoint.state.items[2]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* (yield* CommittedTransitionsFx).read;
				const attempt = yield* applyReceiveInventoryItemsFx(cargo.id, owner.id).pipe(
					Effect.result,
				);
				return {
					before,
					attempt,
					after: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		expect(Result.isFailure(result.attempt)).toBe(true);
		expect(result.after).toBe(result.before);
		expect(result.after.runtime.spaces).toEqual(checkpoint.state.spaces);
		expect(result.after.runtime.spaces.some(({ ownerId }) => ownerId === owner.id)).toBe(false);
	});

	it("destroys the retired owner rooms and initializes independent successor rooms", () => {
		const checkpoint = inventoryCheckpointFn(
			inventoryStateFn([
				{
					id: 2,
					revision: 3,
					itemUid: U.warehouse,
					x: 0,
				},
				{
					id: 4,
					revision: 5,
					itemUid: U.upgrade,
					x: 1,
				},
			]),
		);
		const owner = checkpoint.state.items[0]!;
		const upgrade = checkpoint.state.items[1]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* enterInventoryFx(owner.id);
				yield* applyReceiveInventoryItemsFx(upgrade.id, owner.id);
				const retired = yield* readRuntimeFx();
				const successor = retired.items.find(({ item }) => item.uid === U.warehouse);
				if (successor === undefined) throw new Error("Expected fresh upgraded owner.");
				return {
					before,
					retired,
					successor,
					after: yield* enterInventoryFx(successor.id),
				};
			}).pipe(
				useGameFx({
					config: inventoryTestConfigFn(),
					checkpoint,
				}),
			),
		);
		expect(result.retired.items.some(({ id }) => id === owner.id)).toBe(false);
		expect(
			result.retired.spaces.find(({ id }) => id === result.before.currentSpace),
		).toBeUndefined();
		expect(result.retired.spaces.some(({ ownerId }) => ownerId === result.successor.id)).toBe(
			false,
		);
		expect(result.after.currentSpace).not.toBe(result.before.currentSpace);
		const oldIds = new Set(
			result.before.items
				.filter((item) => item.location.space === result.before.currentSpace)
				.map(({ id }) => id),
		);
		expect(result.after.items.some(({ id }) => oldIds.has(id))).toBe(false);
	});
});
