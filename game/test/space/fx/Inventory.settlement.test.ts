import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createInventoryExecutionFx } from "~test/space/support/createInventoryExecutionFx";

it("discards active interior work without settling its output on later ticks", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = inventoryTestConfigFn();
				config.items[U.token]!.production = {
					lines: [
						{
							uid: 301,
							title: "Work",
							input: [],
							runtimeMs: 1000,
							ui: "default",
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "item",
										subject: "item",
										itemUid: U.token,
										placement: "drop",
										quantity: {
											min: 1,
											max: 1,
										},
									},
								],
							},
						},
					],
				};
				const checkpoint = inventoryCheckpointFn();
				const fixture = yield* createInventoryExecutionFx(config, checkpoint);
				const entered = yield* fixture.enterFx(2);
				const worker = entered.items.find(
					({ location }) => location.space === entered.currentSpace,
				)!;
				yield* fixture.startFx(worker.id, 301);
				yield* fixture.advanceFx(2);
				expect(
					(yield* fixture.stateFx).jobs.some(
						({ ownerItemId }) => ownerItemId === worker.id,
					),
				).toBe(true);
				expect((yield* fixture.removeFx(2)).jobs).toEqual([]);
				yield* fixture.advanceFx(20);
				const later = yield* fixture.stateFx;
				expect(later.items.map(({ id }) => id)).toEqual(
					checkpoint.state.items.slice(1).map(({ id }) => id),
				);
				expect(later.spaces).toEqual(checkpoint.state.spaces);
			}),
		),
	);
});
it("a Lifetime Line cannot create an Inventory after explicitly removing its owner", async () => {
	await Effect.runPromise(
		Effect.scoped(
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
		),
	);
});
