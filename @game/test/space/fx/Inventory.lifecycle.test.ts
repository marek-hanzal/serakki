import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it.effect("returns to the existing rebuilt home instead of surviving history after hydration", () =>
	Effect.gen(function* () {
		const config = inventoryTestConfigFn(),
			state = inventoryStateFn();
		state.spaces.push({
			id: 8,
			ownerId: 0,
			creatingDef: U.initial,
			activeDef: U.initial,
		});
		for (const item of state.items) item.location.space = 8;
		config.spaces.find(({ uid }) => uid === U.room7)!.board = [
			{
				itemUid: U.token,
				x: 4,
				y: 0,
			},
		];
		const first = state.items[0]!,
			second = state.items[1]!;
		const fixture = yield* createInventoryExecutionFx(config, inventoryCheckpointFn(state));
		yield* fixture.commandFx({
			op: "studio.resetSpace",
			payload: {
				space: 1,
				spaceUid: U.room7,
			},
		});
		const one = yield* fixture.enterFx(first.id);
		const two = yield* fixture.enterFx(second.id);
		const saved = yield* fixture.checkpointFx;
		const restored = yield* createInventoryExecutionFx(config, saved);
		expect(yield* restored.checkpointFx).toEqual(saved);
		const removed = yield* restored.removeFx(second.id);
		expect(removed.currentSpace).toBe(1);
		expect(removed.previousSpace).toBe(one.currentSpace);
		expect(removed.spaces.find(({ id }) => id === 1)).toEqual({
			id: 1,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.room7,
		});
		const home = saved.state.items.filter(({ location }) => location.space === 1);
		expect(home).toHaveLength(1);
		expect(removed.items.filter(({ location }) => location.space === 1)).toEqual(home);
		expect(yield* restored.navigationFx).toEqual([
			{
				type: "current-space:changed",
				previousSpace: two.currentSpace,
				currentSpace: 1,
				destroyedSpaceUid: U.room,
			},
		]);
		expect(removed.spaces.some(({ id }) => id === two.currentSpace)).toBe(false);
		expect(removed.items.some(({ location }) => location.space === two.currentSpace)).toBe(
			false,
		);
		expect((yield* restored.enterFx(first.id)).currentSpace).toBe(one.currentSpace);
	}),
);

it.effect(
	"initializes self-referential spaces lazily and recursively deletes nested rooms with start fallback",
	() =>
		Effect.gen(function* () {
			const config = inventoryTestConfigFn();
			config.spaces[0]!.board = [
				{
					itemUid: U.warehouse,
					x: 0,
					y: 0,
				},
			];
			const checkpoint = inventoryCheckpointFn(),
				first = checkpoint.state.items[0]!,
				second = checkpoint.state.items[1]!;
			const fixture = yield* createInventoryExecutionFx(config, checkpoint);
			const outer = yield* fixture.enterFx(first.id);
			const child = outer.items.find(
				({ location }) => location.space === outer.currentSpace,
			)!;
			expect(outer.items).toHaveLength(4);
			expect(outer.spaces).toHaveLength(2);
			expect(outer.spaces.some(({ ownerId }) => ownerId === child.id)).toBe(false);
			const inner = yield* fixture.enterFx(child.id);
			expect(inner.items).toHaveLength(5);
			expect(inner.spaces).toHaveLength(3);
			expect(inner.previousSpace).toBe(outer.currentSpace);
			const removed = yield* fixture.removeFx(first.id);
			expect(yield* fixture.navigationFx).toEqual([
				{
					type: "current-space:changed",
					previousSpace: inner.currentSpace,
					currentSpace: 1,
					destroyedSpaceUid: U.room,
				},
			]);
			expect(removed.currentSpace).toBe(1);
			expect(removed.previousSpace).toBeUndefined();
			expect(removed.spaces).toEqual(checkpoint.state.spaces);
			expect(removed.items.map(({ id }) => id)).toEqual(
				checkpoint.state.items.slice(1).map(({ id }) => id),
			);
			expect(removed.jobs).toEqual([]);
			const reused = yield* fixture.enterFx(second.id);
			expect(reused.currentSpace).not.toBe(outer.currentSpace);
			expect(reused.spaces.find(({ id }) => id === reused.currentSpace)).toEqual({
				id: reused.currentSpace,
				ownerId: second.id,
				creatingDef: U.room,
				activeDef: U.room,
			});
		}),
);

it.effect(
	"a template reset destroys nested owned rooms while preserving the surviving outer binding, and a home reset evacuates the viewed room",
	() =>
		Effect.gen(function* () {
			const config = inventoryTestConfigFn();
			config.spaces[0]!.board = [
				{
					itemUid: U.warehouse,
					x: 0,
					y: 0,
				},
			];
			const checkpoint = inventoryCheckpointFn();
			const fixture = yield* createInventoryExecutionFx(config, checkpoint);
			const outer = yield* fixture.enterFx(checkpoint.state.items[0]!.id);
			const child = outer.items.find(
				({ location }) => location.space === outer.currentSpace,
			)!;
			const inner = yield* fixture.enterFx(child.id);
			yield* fixture.enterFx(checkpoint.state.items[0]!.id);
			yield* fixture.commandFx({
				op: "studio.resetSpace",
				payload: {
					space: outer.currentSpace,
					spaceUid: U.room,
				},
			});
			const reset = yield* fixture.stateFx;
			expect(reset.currentSpace).toBe(outer.currentSpace);
			expect(reset.spaces.find(({ id }) => id === outer.currentSpace)).toEqual({
				id: outer.currentSpace,
				ownerId: checkpoint.state.items[0]!.id,
				creatingDef: U.room,
				activeDef: U.room,
			});
			expect(reset.items.some(({ id }) => id === child.id)).toBe(false);
			expect(reset.spaces.some(({ id }) => id === inner.currentSpace)).toBe(false);
			expect(reset.previousSpace).toBeUndefined();
			expect(
				reset.items.filter(({ location }) => location.space === outer.currentSpace),
			).toHaveLength(1);
			yield* fixture.commandFx({
				op: "studio.resetSpace",
				payload: {
					space: 1,
					spaceUid: U.room7,
				},
			});
			const home = yield* fixture.stateFx;
			expect(home.currentSpace).toBe(1);
			expect(home.spaces).toEqual([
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
					previousSpace: outer.currentSpace,
					currentSpace: 1,
					destroyedSpaceUid: U.room,
				},
			]);
		}),
);
