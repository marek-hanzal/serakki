import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	enterInventoryFx,
	removeInventoryItemFx,
} from "~test/space/support/inventoryTestConfig";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

describe("Inventory settlement", () => {
	it("discards active interior work without settling its output on later ticks", () => {
		const config = inventoryTestConfigFn();

		config.items.token!.production = {
			maxQueueSize: config.items.token!.production?.maxQueueSize ?? 1,
			defaultLineUid: "work",
			lines: [
				{
					...ProductionLineSchema.parse({
						...config.items.warehouse!.production!.lines[0]!,
						uid: "work",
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
													subject: "item" as const,
													type: "item",
													itemUid: "token",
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
					uid: "work",
					runtimeMs: 1000,
					ui: "default",
				},
			],
		};
		const result = Effect.runSync(
			Effect.gen(function* () {
				const entered = yield* enterInventoryFx("first");
				const worker = entered.items.find(
					(item) =>
						item.location.scope === "board" &&
						item.location.space === entered.currentSpace,
				)!;
				yield* enqueueDefaultLineFx({
					ownerItemId: worker.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const working = yield* readRuntimeFx();
				const removed = yield* removeInventoryItemFx("first");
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
					state: inventoryStateFn(),
				}),
			),
		);
		expect(result.working.jobs.some((job) => job.ownerItemId === result.worker.id)).toBe(true);
		expect(result.removed.jobs).toEqual([]);
		expect(result.removed.jobQueue).toEqual([]);
		expect(result.later.items.map((item) => item.id)).toEqual([
			"second",
			"cargo",
		]);
		expect(result.later.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		});
	});

	it("a Lifetime Line cannot create an Inventory after explicitly removing its owner", () => {
		const config = inventoryTestConfigFn();
		config.items.warehouse!.interval = [
			...(config.items.warehouse!.interval ?? []).filter((timer) => timer.uid !== "phase"),
			{
				uid: "phase",
				intervalMs: 100,
				lines: [
					{
						...LineSchema.parse({
							uid: "expiry:warehouse",
							title: "Close the warehouse",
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
														type: "remove",
													},
													{
														type: "space",
														space: {
															type: "inventory",
															spaceUid: "room",
														},
													},
												],
											},
										],
									},
								],
							},
						}),
						weight: 1,
					},
				],
			},
		];
		const state = inventoryStateFn([
			{
				id: "first",
				itemUid: "warehouse",
				x: 0,
			},
		]);
		state.items[0]!.schedule = {
			phase: {
				remainingMs: 100,
				pulseSequence: 0,
			},
		};
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(result.items).toEqual([]);
		expect(result.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		});
		expect(result.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.previousSpace).toBeUndefined();
	});
});
