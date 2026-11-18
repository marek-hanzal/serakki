import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";
import {
	returningInventoryConfigFn,
	returningInventoryStateFn,
	ReturningInventoryTestUids as R,
} from "./Inventory.returningDelivery.test/fixture";

it.each([
	"remove",
	"expire",
] as const)(
	"preserves independent Board identity and nested Inventory when a remote room is destroyed by %s",
	async (mode) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const state = returningInventoryStateFn(),
						owner = state.items[0]!,
						producer = state.items[1]!;
					if (mode === "expire")
						owner.schedule = {
							[R.phase]: {
								remainingMs: 100,
							},
						};
					const config = returningInventoryConfigFn(mode === "expire");
					const fixture = yield* createInventoryExecutionFx(
						config,
						inventoryCheckpointFn(state),
					);
					yield* fixture.interactFx(producer.id, owner.id);
					const before = yield* fixture.stateFx;
					if (mode === "expire") yield* fixture.advanceFx(1);
					else yield* fixture.removeFx(owner.id);
					const after = yield* fixture.stateFx;
					for (const survivor of state.items.slice(2))
						expect(after.items.find(({ id }) => id === survivor.id)).toEqual(
							before.items.find(({ id }) => id === survivor.id),
						);
					expect(
						after.items.some(({ id }) => id === owner.id || id === producer.id),
					).toBe(false);
					expect(after.spaces).toEqual(state.spaces);
					const saved = yield* fixture.checkpointFx;
					const restored = yield* createInventoryExecutionFx(config, saved);
					expect(yield* restored.checkpointFx).toEqual(saved);
				}),
			),
		);
	},
);
it("destroys a Board root inside a nested room and its own Inventory tree without settlement", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const state = returningInventoryStateFn(),
					owner = state.items[0]!,
					producer = state.items[1]!;
				state.spaces.push(
					{
						id: 16,
						ownerId: owner.id,
						creatingDef: U.room,
						activeDef: U.room,
					},
					{
						id: 17,
						ownerId: 18,
						creatingDef: U.room,
						activeDef: U.room,
					},
				);
				state.items.push({
					id: 18,
					revision: 19,
					itemUid: U.token,
					location: {
						space: 16,
						position: {
							x: 0,
							y: 0,
						},
					},
				});
				state.items[2]!.location = {
					space: 17,
					position: {
						x: 1,
						y: 0,
					},
				};
				const fixture = yield* createInventoryExecutionFx(
					returningInventoryConfigFn(),
					inventoryCheckpointFn(state),
				);
				const after = yield* fixture.removeFx(owner.id);
				expect(after.items.map(({ id }) => id)).toEqual([
					producer.id,
				]);
				expect(after.spaces).toEqual([
					state.spaces[0],
				]);
			}),
		),
	);
});
it("keeps a real session running when Tick destroys a remote Inventory while independent Board owners survive", async () => {
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
			"Date",
			"performance",
		],
	});
	try {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const state = returningInventoryStateFn(),
						owner = state.items[0]!,
						producer = state.items[1]!,
						material = state.items[2]!;
					owner.schedule = {
						[R.phase]: {
							remainingMs: 100,
						},
					};
					const fixture = yield* createInventoryExecutionFx(
						returningInventoryConfigFn(true),
						inventoryCheckpointFn(state),
					);
					yield* fixture.interactFx(producer.id, owner.id);
					const before = yield* fixture.stateFx;
					yield* fixture.execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					const after = yield* fixture.stateFx;
					expect(fixture.execution.readSnapshotFn().fatal).toBeNull();
					expect(after.time).toBeGreaterThan(before.time);
					expect(after.items.find(({ id }) => id === material.id)?.location).toEqual(
						material.location,
					);
					expect(after.items.some(({ id }) => id === owner.id)).toBe(false);
				}),
			),
		);
	} finally {
		vi.useRealTimers();
	}
});
