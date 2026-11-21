import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
	inventoryCheckpointFn,
	inventoryStateFn,
	inventoryTestConfigFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

const phase = 302;
const boardFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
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
	const config = inventoryTestConfigFn();
	config.items[U.warehouse]!.interval = [
		{
			uid: phase,
			type: "sequence",
			intervalMs: 100,
			outcome: [
				{
					type: "remove",
				},
			],
		},
	];
	const state = inventoryStateFn([
		{
			id: 2,
			revision: 3,
			itemUid: U.warehouse,
			x: 0,
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.token,
			x: 1,
		},
		{
			id: 6,
			revision: 7,
			itemUid: U.upgrade,
			x: 2,
		},
	]);
	const [owner, producer, material] = state.items;
	if (owner === undefined || producer === undefined || material === undefined)
		throw new Error("Returning delivery fixture lost a participant.");
	owner.schedule = {
		[phase]: {
			remainingMs: 100,
		},
	};
	// The independent Upgrade owns a Room with a nested Room of its own.
	state.spaces.push(
		{
			id: 8,
			ownerId: material.id,
			creatingDef: U.room,
			activeDef: U.room,
		},
		{
			id: 9,
			ownerId: 10,
			creatingDef: U.room,
			activeDef: U.room,
		},
	);
	const tokenFn = (id: number, space: number, x: number) => ({
		id,
		revision: id + 1,
		itemUid: U.token,
		location: boardFn(space, x),
	});
	state.items.push(tokenFn(10, 8, 1), tokenFn(12, 8, 0), tokenFn(14, 9, 0));
	try {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createInventoryExecutionFx(
						config,
						inventoryCheckpointFn(state),
					);
					yield* fixture.interactFx(producer.id, owner.id);
					const before = yield* fixture.stateFx;
					yield* fixture.execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					const after = yield* fixture.stateFx;
					expect(fixture.execution.readSnapshotFn().fatal).toBeNull();
					expect(after.timeOfDayMs).toBeGreaterThan(before.timeOfDayMs);
					expect(after.items.find(({ id }) => id === material.id)?.location).toEqual(
						material.location,
					);
					expect(after.items.some(({ id }) => id === owner.id)).toBe(false);
					// The independent Upgrade's nested Inventory survives unchanged.
					for (const id of [
						10,
						12,
						14,
					]) {
						const survivor = before.items.find((item) => item.id === id);
						expect(survivor?.itemUid).toBe(U.token);
						expect(after.items.find((item) => item.id === id)).toEqual(survivor);
					}
					expect(after.spaces.map(({ id }) => id)).toEqual(
						expect.arrayContaining([
							8,
							9,
						]),
					);
				}),
			),
		);
	} finally {
		vi.useRealTimers();
	}
});
