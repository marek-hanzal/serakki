import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { timeConditions } from "~test/condition/support/timeConditions";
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
	it("ages Board phase and lifetime in the selected Space across a position change", () => {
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
					...timeConditions,
					...base.items.temporary,
					interval: [
						{
							uid: "interval",
							intervalMs: 100,
							type: "sequence",
							outcome: [],
						},
						{
							uid: "phase",
							intervalMs: 600,
							type: "sequence",
							outcome: [],
						},
					],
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
									location: board(2),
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
				interval: {
					remainingMs: 100,
					pulseSequence: 1,
				},
				phase: {
					remainingMs: 500,
					pulseSequence: 0,
				},
			});
		}
	});
	it("explicitly removes a Board Clock owner without relocating its independent peers", () => {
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
					...timeConditions,
					...base.items.temporary,
					production: {
						lines: [
							{
								...createLine({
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
										},
									],
								}),
								uid: "buffer",
								runtimeMs: 0,
								ui: "default",
							},
						],
					},
					interval: [
						{
							uid: "phase",
							intervalMs: 100,
							...{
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
												],
											},
										],
									},
								],
							},
						},
					],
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
				yield* spawnItemFx({
					id: "material",
					itemUid: "temporary",

					location: board(1),
				});
				yield* spawnItemFx({
					id: "child",
					itemUid: "residue",

					location: board(2),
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
});
