import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	enterInventoryFx,
	removeInventoryItemFx,
} from "~test/space/support/inventoryTestConfig";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";

describe("Inventory lifecycle", () => {
	it("returns to the existing rebuilt home instead of surviving history and preserves that state through hydration", () => {
		const config = inventoryTestConfigFn();
		const state = inventoryStateFn();
		const home = state.currentSpace;
		const ownersSpace = readSpaceInstanceIdFn({
			spaceUid: "initial",
		});
		state.spaceUidByInstance[ownersSpace] = "initial";
		for (const item of state.items)
			if (item.location.scope === "board") item.location.space = ownersSpace;
		config.spaces.find(({ uid }) => uid === "room-7")!.board = [
			{
				itemUid: "token",
				x: 4,
				y: 0,
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const rebuilt = yield* resetSpaceFx({
					space: home,
					spaceUid: "room-7",
				});
				const first = yield* enterInventoryFx("first");
				const second = yield* enterInventoryFx("second");
				const removed = yield* removeInventoryItemFx("second");
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const hydrated = yield* fromStateFx({
					state: fromRuntimeFn({
						runtime: removed,
					}),
				});
				const reused = yield* enterInventoryFx("first");
				return {
					rebuilt,
					transition,
					hydrated,
					first,
					second,
					removed,
					reused,
				};
			}).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(result.second.previousSpace).toBe(result.first.currentSpace);
		expect(result.removed.currentSpace).toBe(home);
		expect(result.removed.spaceUidByInstance[home]).toBe("room-7");
		const homeItems = result.rebuilt.items.filter(
			(item) => item.location.scope === "board" && item.location.space === home,
		);
		expect(homeItems).toHaveLength(1);
		for (const item of homeItems)
			expect(result.removed.items.find(({ id }) => id === item.id)).toBe(item);
		expect(
			fromRuntimeFn({
				runtime: result.hydrated,
			}),
		).toEqual(
			fromRuntimeFn({
				runtime: result.removed,
			}),
		);
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: result.second.currentSpace,
				currentSpace: home,
				destroyedSpaceUid: "room",
			},
		]);
		expect(result.removed.previousSpace).toBe(result.first.currentSpace);
		expect(result.removed.spaceUidByInstance[result.second.currentSpace]).toBeUndefined();
		expect(
			result.removed.items.some(
				(item) =>
					item.location.scope === "board" &&
					item.location.space === result.second.currentSpace,
			),
		).toBe(false);
		expect(result.reused.currentSpace).toBe(result.first.currentSpace);
	});

	it("initializes self-referential spaces lazily and recursively deletes nested rooms with start fallback", () => {
		const config = inventoryTestConfigFn();
		config.spaces![0]!.board = [
			{
				itemUid: "warehouse",
				x: 0,
				y: 0,
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const outer = yield* enterInventoryFx("first");
				const child = outer.items.find(
					(item) =>
						item.location.scope === "board" &&
						item.location.space === outer.currentSpace,
				)!;
				const inner = yield* enterInventoryFx(child.id);
				const removed = yield* removeInventoryItemFx("first");
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const reused = yield* enterInventoryFx("second");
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
					state: inventoryStateFn(),
				}),
			),
		);
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: result.inner.currentSpace,
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				destroyedSpaceUid: "room",
			},
		]);
		expect(result.outer.items).toHaveLength(4);
		expect(result.child.inventories).toBeUndefined();
		expect(Object.keys(result.outer.spaceUidByInstance)).toHaveLength(2);
		expect(result.inner.items).toHaveLength(5);
		expect(Object.keys(result.inner.spaceUidByInstance)).toHaveLength(3);
		expect(result.inner.previousSpace).toBe(result.outer.currentSpace);
		expect(result.removed.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.removed.previousSpace).toBeUndefined();
		expect(result.removed.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		});
		expect(result.removed.items.map((item) => item.id)).toEqual([
			"second",
			"cargo",
		]);
		expect(result.removed.jobs).toEqual([]);
		expect(result.removed.jobQueue).toEqual([]);
		expect(result.reused.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room",
				ownerItemId: "second",
			}),
		);
		expect(result.reused.currentSpace).not.toBe(result.outer.currentSpace);
		expect(result.reused.items.find((item) => item.id === "second")?.inventories?.room).toBe(
			result.reused.currentSpace,
		);
	});

	it("a template reset destroys nested owned rooms while preserving the surviving outer binding", () => {
		const config = inventoryTestConfigFn();
		config.spaces![0]!.board = [
			{
				itemUid: "warehouse",
				x: 0,
				y: 0,
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const outer = yield* enterInventoryFx("first");
				const child = outer.items.find(
					(item) =>
						item.location.scope === "board" &&
						item.location.space === outer.currentSpace,
				)!;
				const inner = yield* enterInventoryFx(child.id);
				yield* enterInventoryFx("first");
				const reset = yield* resetSpaceFx({
					spaceUid: "room",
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
					state: inventoryStateFn(),
				}),
			),
		);
		expect(result.reset.currentSpace).toBe(result.outer.currentSpace);
		expect(result.reset.items.find((item) => item.id === "first")?.inventories?.room).toBe(
			result.outer.currentSpace,
		);
		expect(result.reset.items.some((item) => item.id === result.child.id)).toBe(false);
		expect(result.reset.spaceUidByInstance[result.inner.currentSpace]).toBeUndefined();
		expect(result.reset.previousSpace).toBeUndefined();
		expect(
			result.reset.items.filter(
				(item) =>
					item.location.scope === "board" &&
					item.location.space === result.outer.currentSpace,
			),
		).toHaveLength(1);
	});
});
