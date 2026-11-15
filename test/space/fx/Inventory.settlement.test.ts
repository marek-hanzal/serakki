import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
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
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

describe("Inventory settlement", () => {
	it("discards active interior work without settling its output on later ticks", () => {
		const config = inventoryTestConfigFn();
		config.items[U.token]!.production = {
			lines: [
				{
					...ProductionLineSchema.parse({
						...config.items[U.warehouse]!.production!.lines[0]!,
						uid: 301,
						title: "Work",
						description: "Work",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item",
													type: "item",
													itemUid: U.token,
													placement: "drop",
													quantity: {
														min: 1,
														max: 1,
													},
												},
											],
										},
									],
								},
							],
						},
					}),
					uid: 301,
					runtimeMs: 1000,
					ui: "default",
				},
			],
		};
		const checkpoint = inventoryCheckpointFn();
		const owner = checkpoint.state.items[0]!;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const entered = yield* enterInventoryFx(owner.id);
				const worker = entered.items.find(
					(item) => item.location.space === entered.currentSpace,
				)!;
				yield* startActionLineFx({
					ownerItemId: worker.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const working = yield* readRuntimeFx();
				const removed = yield* removeInventoryItemFx(owner.id);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2000,
				});
				return {
					worker,
					working,
					removed,
					later: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		expect(result.working.jobs.some((job) => job.ownerItemId === result.worker.id)).toBe(true);
		expect(result.removed.jobs).toEqual([]);
		expect(result.later.items.map((item) => item.id)).toEqual(
			checkpoint.state.items.slice(1).map(({ id }) => id),
		);
		expect(result.later.spaces).toEqual(checkpoint.state.spaces);
	});

	it("a Lifetime Line cannot create an Inventory after explicitly removing its owner", () => {
		const config = inventoryTestConfigFn();
		config.items[U.warehouse]!.interval = [
			...(config.items[U.warehouse]!.interval ?? []).filter((timer) => timer.uid !== 301),
			{
				uid: 301,
				intervalMs: 100,
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1,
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
						],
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
			[301]: {
				remainingMs: 100,
			},
		};
		const checkpoint = inventoryCheckpointFn(state);
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		expect(result.items).toEqual([]);
		expect(result.spaces).toEqual(checkpoint.state.spaces);
		expect(result.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.spaces,
				spaceUid: U.home,
			}),
		);
		expect(result.previousSpace).toBeUndefined();
	});
});
