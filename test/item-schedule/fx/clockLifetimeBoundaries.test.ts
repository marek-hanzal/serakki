import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { tickClockFx } from "./clockSchedule.test/fixture";
import { createTemporaryMaterialLifecycleTestConfig } from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

const board = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "initial",
	}),
	position: {
		x,
		y: 0,
	},
});

describe("Clock lifetime boundaries", () => {
	it("ages phase and lifetime outside Board and across a scope transition", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			start: {
				...base.start,
				currentSpaceUid: "initial",
			},
			items: {
				...base.items,
				temporary: {
					...constantConditions,
					...base.items.temporary,
					lifetime: {
						durationMs: 600,
						lines: [],
					},
					interval: {
						intervalMs: 100,
						lines: [],
					},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "owner",
					itemUid: "owner",

					location: board(0),
				});
				const material = yield* spawnItemFx({
					id: "material",
					itemUid: "temporary",

					location: board(1),
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
					inputIndex: 0,
					sourceItemId: material.id,
					sourceItemRevision: material.revision,
				});
				const stored = yield* readRuntimeFx();
				const aging = yield* advanceItemSchedulesFx({
					stepStart: stored,
					runtime: stored,
					spaces: new Set([
						board(0).space,
					]),
				});
				const sleeping = yield* advanceItemSchedulesFx({
					stepStart: stored,
					runtime: stored,
					spaces: new Set([
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
					]),
				});
				expect(sleeping.runtime).toBe(stored);
				const returned = {
					...stored,
					items: stored.items.map((item) =>
						item.id === material.id
							? {
									...item,
									location: board(1),
								}
							: item,
					),
				};
				const returnStep = yield* advanceItemSchedulesFx({
					stepStart: stored,
					runtime: returned,
				});
				return {
					aging,
					returnStep,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		for (const resultStep of [
			result.aging,
			result.returnStep,
		]) {
			expect(
				resultStep.runtime.items.find((item) => item.id === "material")?.schedule,
			).toEqual({
				remainingIntervalMs: 100,
				pulseSequence: 1,
				remainingDurationMs: 500,
			});
		}
	});
	it("explicitly removes a buffered Clock owner and returns its buffered roots from the outer owner", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			start: {
				...base.start,
				currentSpaceUid: "initial",
			},
			items: {
				...base.items,
				temporary: {
					...constantConditions,
					...base.items.temporary,
					lines: [
						createLine({
							uid: "buffer",
							input: [
								{
									type: "materials",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "residue",
										},
									},
									quantity: 1,
									mode: "consume",
								},
							],
						}),
						createLine({
							uid: "remove",
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										...constantOutcomeConditions,
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "remove",
														...constantOutcomeConditions,
													},
												],
											},
										],
									},
								],
							},
						}),
					],
					production: {
						maxQueueSize: 1,
						lines: [
							{
								uid: "buffer",
								lineUid: "buffer",
								runtimeMs: 0,
								default: false,
								ui: "default",
								show: "condition:always",
								hide: "condition:never",
							},
						],
					},
					lifetime: {
						durationMs: 100,
						lines: [
							{
								lineUid: "remove",
								weight: 1,
							},
						],
					},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "owner",
					itemUid: "owner",

					location: board(0),
				});
				const material = yield* spawnItemFx({
					id: "material",
					itemUid: "temporary",

					location: board(1),
				});
				const child = yield* spawnItemFx({
					id: "child",
					itemUid: "residue",

					location: board(2),
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: material.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "buffer",
					}),
					inputIndex: 0,
					sourceItemId: child.id,
					sourceItemRevision: child.revision,
				});
				const current = (yield* readRuntimeFx()).items.find(
					(item) => item.id === material.id,
				);
				if (current === undefined) throw new Error("Missing material owner.");
				yield* bufferInputMaterialForTestFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
					inputIndex: 0,
					sourceItemId: current.id,
					sourceItemRevision: current.revision,
				});
				return yield* tickClockFx(100);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.items.some((item) => item.id === "material")).toBe(false);
		expect(result.items.find((item) => item.item.uid === "residue")).toMatchObject({
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "initial",
				}),
			},
		});
	});

	it("runs explicit removal before the next queued request can use it", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const owner = base.items.owner;
		const config = GameConfigSchema.parse({
			...base,
			start: {
				...base.start,
				currentSpaceUid: "initial",
			},
			items: {
				...base.items,
				owner: {
					...constantConditions,
					...owner,
					lines: [
						{
							...createLine({
								uid: "first",
							}),
						},
						{
							...owner.lines[0],
							input: owner.lines[0].input.map((input) => ({
								...input,
							})),
						},
					],
					production: {
						maxQueueSize: 2,
						lines: [
							{
								uid: "first",
								lineUid: "first",
								runtimeMs: 100,
								default: false,
								ui: "default",
								show: "condition:always",
								hide: "condition:never",
							},
							{
								uid: owner.lines[0].uid,
								lineUid: owner.lines[0].uid,
								runtimeMs: 0,
								default: false,
								ui: "default",
								show: "condition:always",
								hide: "condition:never",
							},
						],
					},
				},
				temporary: {
					...constantConditions,
					...base.items.temporary,
					lifetime: {
						durationMs: 100,
						lines: [
							{
								lineUid: "expiry:temporary",
								weight: 1,
							},
						],
					},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "owner",
					itemUid: "owner",

					location: board(0),
				});
				const material = yield* spawnItemFx({
					id: "material",
					itemUid: "temporary",

					location: board(1),
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
					inputIndex: 0,
					sourceItemId: material.id,
					sourceItemRevision: material.revision,
				});
				yield* startLineFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "first",
					}),
				});
				yield* enqueueLineFx({
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:owner",
					}),
				});
				return yield* tickClockFx(100);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.items.some((item) => item.id === "material")).toBe(false);
		expect(result.jobs).toEqual([]);
		expect(result.jobQueue).toMatchObject([
			{
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:owner",
				}),
			},
		]);
	});
});
