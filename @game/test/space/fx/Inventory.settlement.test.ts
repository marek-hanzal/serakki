import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it.effect("a Lifetime Line cannot create an Inventory after explicitly removing its owner", () =>
	Effect.gen(function* () {
		const config = inventoryTestConfigFn();
		config.items[U.warehouse]!.interval = [
			{
				uid: 301,
				intervalMs: 100,
				type: "sequence",
				outcome: [
					{
						type: "remove",
					},
					{
						type: "space",
						space: {
							type: "inventory",
							spaceUid: U.room,
						},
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
		]);
		state.items[0]!.schedule = {
			301: {
				remainingMs: 100,
			},
		};
		const checkpoint = inventoryCheckpointFn(state);
		const fixture = yield* createInventoryExecutionFx(config, checkpoint);
		yield* fixture.advanceFx(2);
		const after = yield* fixture.stateFx;
		expect(after.items).toEqual([]);
		expect(after.spaces).toEqual(checkpoint.state.spaces);
		expect(after.currentSpace).toBe(1);
		expect(after.previousSpace).toBeUndefined();
	}),
);
