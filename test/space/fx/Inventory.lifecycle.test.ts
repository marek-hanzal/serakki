import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { readSavableCheckpointFn } from "~/game-persistence/fn/readSavableCheckpointFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
	enterInventoryFx,
	removeInventoryItemFx,
} from "~test/space/support/inventoryTestConfig";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";

describe("Inventory lifecycle", () => {
	it("returns to the existing rebuilt home instead of surviving history after hydration", () => {
		const config = inventoryTestConfigFn();
		const state = inventoryStateFn();
		const home = state.currentSpace;
		const ownersSpace = 8;
		state.spaces.push({
			id: ownersSpace,
			ownerId: 0,
			creatingDef: U.initial,
			activeDef: U.initial,
		});
		for (const item of state.items) item.location.space = ownersSpace;
		const checkpoint = inventoryCheckpointFn(state);
		const firstOwner = state.items[0]!;
		const secondOwner = state.items[1]!;
		config.spaces.find(({ uid }) => uid === U.room7)!.board = [
			{
				itemUid: U.token,
				x: 4,
				y: 0,
			},
		];
		const { first, second, saved } = Effect.runSync(
			Effect.gen(function* () {
				yield* resetSpaceFx({
					space: home,
					spaceUid: U.room7,
				});
				const first = yield* enterInventoryFx(firstOwner.id);
				const second = yield* enterInventoryFx(secondOwner.id);
				return {
					first,
					second,
					saved: readSavableCheckpointFn(yield* (yield* RuntimeStoreFx).readCheckpoint),
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const hydrated = yield* readRuntimeFx();
				const hydratedCheckpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
				const removed = yield* removeInventoryItemFx(secondOwner.id);
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const reused = yield* enterInventoryFx(firstOwner.id);
				return {
					transition,
					hydrated,
					hydratedCheckpoint,
					removed,
					reused,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: saved,
				}),
			),
		);
		expect(second.previousSpace).toBe(first.currentSpace);
		expect(result.hydratedCheckpoint).toEqual(saved);
		expect(result.removed.currentSpace).toBe(home);
		expect(result.removed.spaces.find(({ id }) => id === home)).toEqual({
			id: home,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.room7,
		});
		const homeItems = result.hydrated.items.filter((item) => item.location.space === home);
		expect(homeItems).toHaveLength(1);
		for (const item of homeItems)
			expect(result.removed.items.find(({ id }) => id === item.id)).toBe(item);
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: second.currentSpace,
				currentSpace: home,
				destroyedSpaceUid: U.room,
			},
		]);
		expect(result.removed.previousSpace).toBe(first.currentSpace);
		expect(result.removed.spaces.find(({ id }) => id === second.currentSpace)).toBeUndefined();
		expect(
			result.removed.items.some((item) => item.location.space === second.currentSpace),
		).toBe(false);
		expect(result.reused.currentSpace).toBe(first.currentSpace);
	});

	it("initializes self-referential spaces lazily and recursively deletes nested rooms with start fallback", () => {
		const config = inventoryTestConfigFn();
		config.spaces[0]!.board = [
			{
				itemUid: U.warehouse,
				x: 0,
				y: 0,
			},
		];
		const checkpoint = inventoryCheckpointFn();
		const firstOwner = checkpoint.state.items[0]!;
		const secondOwner = checkpoint.state.items[1]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const outer = yield* enterInventoryFx(firstOwner.id);
				const child = outer.items.find(
					(item) => item.location.space === outer.currentSpace,
				)!;
				const inner = yield* enterInventoryFx(child.id);
				const removed = yield* removeInventoryItemFx(firstOwner.id);
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const reused = yield* enterInventoryFx(secondOwner.id);
				return {
					transition,
					outer,
					child,
					inner,
					removed,
					reused,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		const home = checkpoint.state.currentSpace;
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: result.inner.currentSpace,
				currentSpace: home,
				destroyedSpaceUid: U.room,
			},
		]);
		expect(result.outer.items).toHaveLength(4);
		expect(result.outer.spaces.some(({ ownerId }) => ownerId === result.child.id)).toBe(false);
		expect(result.outer.spaces).toHaveLength(2);
		expect(result.inner.items).toHaveLength(5);
		expect(result.inner.spaces).toHaveLength(3);
		expect(result.inner.previousSpace).toBe(result.outer.currentSpace);
		expect(result.removed.currentSpace).toBe(home);
		expect(result.removed.previousSpace).toBeUndefined();
		expect(result.removed.spaces).toEqual(checkpoint.state.spaces);
		expect(result.removed.items.map((item) => item.id)).toEqual(
			checkpoint.state.items.slice(1).map(({ id }) => id),
		);
		expect(result.removed.jobs).toEqual([]);
		expect(result.reused.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.reused.spaces,
				spaceUid: U.room,
				ownerItemId: secondOwner.id,
			}),
		);
		expect(result.reused.currentSpace).not.toBe(result.outer.currentSpace);
		expect(result.reused.spaces.find(({ id }) => id === result.reused.currentSpace)).toEqual({
			id: result.reused.currentSpace,
			ownerId: secondOwner.id,
			creatingDef: U.room,
			activeDef: U.room,
		});
	});

	it("a template reset destroys nested owned rooms while preserving the surviving outer binding", () => {
		const config = inventoryTestConfigFn();
		config.spaces[0]!.board = [
			{
				itemUid: U.warehouse,
				x: 0,
				y: 0,
			},
		];
		const checkpoint = inventoryCheckpointFn();
		const firstOwner = checkpoint.state.items[0]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const outer = yield* enterInventoryFx(firstOwner.id);
				const child = outer.items.find(
					(item) => item.location.space === outer.currentSpace,
				)!;
				const inner = yield* enterInventoryFx(child.id);
				yield* enterInventoryFx(firstOwner.id);
				const reset = yield* resetSpaceFx({
					spaceUid: U.room,
				});
				return {
					outer,
					child,
					inner,
					reset,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		expect(result.reset.currentSpace).toBe(result.outer.currentSpace);
		expect(
			readSpaceInstanceIdFn({
				spaces: result.reset.spaces,
				spaceUid: U.room,
				ownerItemId: firstOwner.id,
			}),
		).toBe(result.outer.currentSpace);
		expect(result.reset.items.some((item) => item.id === result.child.id)).toBe(false);
		expect(
			result.reset.spaces.find(({ id }) => id === result.inner.currentSpace),
		).toBeUndefined();
		expect(result.reset.previousSpace).toBeUndefined();
		expect(
			result.reset.items.filter((item) => item.location.space === result.outer.currentSpace),
		).toHaveLength(1);
	});
});
