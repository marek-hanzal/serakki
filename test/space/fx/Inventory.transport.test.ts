import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	enterInventoryFx,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

describe("Inventory transport", () => {
	it("sends interacted items into a room that an outcome created first", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const entered = yield* enterInventoryFx("first");
				yield* applyReceiveInventoryItemsFx("cargo", "first");
				return {
					entered,
					transported: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: inventoryTestConfigFn(),
					state: inventoryStateFn(),
				}),
			),
		);
		const room = result.entered.currentSpace;
		expect(result.transported.items.find((item) => item.id === "first")?.inventories).toEqual({
			room,
		});
		expect(
			result.transported.items.find((item) => item.id === "cargo")?.location,
		).toMatchObject({
			scope: "board",
			space: room,
		});
		expect(result.transported.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[room]: "room",
		});
	});

	it("keeps transport separate when the interaction references another template", () => {
		const config = inventoryTestConfigFn();
		config.spaces!.push({
			...structuredClone(config.spaces![0]!),
			uid: "hidden-room",
		});
		const interaction = config.items.warehouse!.interactions![0]!;
		const line = readInteractionLinesFn(interaction.dragged)[0];
		const drop = readOutcomeRollsFn(readOutcomeSetsFn(line?.outcome)?.[0])[0].outcome[0];
		if (drop?.type !== "item") throw new Error("Expected a Drop");
		const destination = drop.destination;
		if (typeof destination !== "object" || destination.type !== "inventory")
			throw new Error("Expected an Inventory interaction destination");
		destination.spaceUid = "hidden-room";
		const result = Effect.runSync(
			Effect.gen(function* () {
				const entered = yield* enterInventoryFx("first");
				yield* applyReceiveInventoryItemsFx("cargo", "first");
				return {
					entered,
					transported: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
					state: inventoryStateFn(),
				}),
			),
		);
		const visibleRoom = result.entered.currentSpace;
		const hiddenRoom = result.transported.items.find((item) => item.id === "first")
			?.inventories?.["hidden-room"];
		expect(hiddenRoom).toBeDefined();
		expect(hiddenRoom).not.toBe(visibleRoom);
		expect(
			result.transported.items.find((item) => item.id === "cargo")?.location,
		).toMatchObject({
			scope: "board",
			space: hiddenRoom,
		});
		expect(result.transported.currentSpace).toBe(visibleRoom);
		expect(result.transported.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[visibleRoom]: "room",
			[hiddenRoom!]: "hidden-room",
		});
	});

	it("drops near the occupied center of a new template room and shares it with subsequent navigation", () => {
		const config = inventoryTestConfigFn();
		config.spaces![0]!.width = 5;
		config.spaces![0]!.height = 3;
		config.spaces![0]!.board[0]!.x = 2;
		config.spaces![0]!.board[0]!.y = 1;
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* applyReceiveInventoryItemsFx("cargo", "first");
				const transported = yield* readRuntimeFx();
				const entered = yield* enterInventoryFx("first");
				return {
					transported,
					entered,
				};
			}).pipe(
				useGameFx({
					config,
					state: inventoryStateFn(),
				}),
			),
		);
		const room = result.transported.items.find((item) => item.id === "first")!.inventories
			?.room;
		expect(room).toBeDefined();
		expect(result.transported.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.transported.previousSpace).toBeUndefined();
		expect(result.transported.items.find((item) => item.id === "cargo")?.location).toEqual({
			scope: "board",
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
		config.spaces![0]!.mask = [
			{
				x: 1,
				y: 0,
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* (yield* CommittedTransitionsFx).read;
				const attempt = yield* applyReceiveInventoryItemsFx("cargo", "first").pipe(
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
					state: inventoryStateFn(),
				}),
			),
		);
		expect(Result.isFailure(result.attempt)).toBe(true);
		expect(result.after).toBe(result.before);
		expect(result.after.runtime.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		});
		expect(
			result.after.runtime.items.find((item) => item.id === "first")?.inventories,
		).toBeUndefined();
	});

	it("destroys the retired owner rooms and initializes independent successor rooms", () => {
		const state = inventoryStateFn([
			{
				id: "first",
				itemUid: "warehouse",
				x: 0,
			},
			{
				id: "upgrade",
				itemUid: "upgrade",
				x: 1,
			},
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* enterInventoryFx("first");
				yield* applyReceiveInventoryItemsFx("upgrade", "first");
				const retired = yield* readRuntimeFx();
				const successor = retired.items.find(({ item }) => item.uid === "warehouse");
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
					state,
				}),
			),
		);
		expect(result.retired.items.some(({ id }) => id === "first")).toBe(false);
		expect(result.retired.spaceUidByInstance[result.before.currentSpace]).toBeUndefined();
		expect(result.successor.inventories).toBeUndefined();
		expect(result.after.currentSpace).not.toBe(result.before.currentSpace);
		const oldIds = new Set(
			result.before.items
				.filter(
					(item) =>
						item.location.scope === "board" &&
						item.location.space === result.before.currentSpace,
				)
				.map(({ id }) => id),
		);
		expect(result.after.items.some(({ id }) => oldIds.has(id))).toBe(false);
	});
});
