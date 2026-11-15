import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { tickClockFx } from "./clockSchedule.test/fixture";
import {
	TemporaryMaterialTestUids as U,
	createTemporaryMaterialLifecycleTestConfig,
} from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

const board = (x: number, space: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});

describe("Clock lifetime boundaries", () => {
	it("ages Board phase and lifetime across a position change", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			counters: [
				...base.counters,
				{
					uid: 501,
					title: "Completed pulses",
				},
			],
			start: {
				...base.start,
				currentSpaceUid: U.initial,
				initialSpaceUids: [
					...base.start.initialSpaceUids,
					U.initial,
				],
			},
			items: {
				...base.items,
				[U.temporary]: {
					...base.items[U.temporary],
					counters: [
						{
							uid: 501,
							min: 0,
							max: 100,
							initial: 0,
						},
					],
					interval: [
						{
							uid: U.interval,
							intervalMs: 100,
							type: "sequence",
							outcome: [
								{
									type: "counter",
									counterUid: 501,
									delta: 1,
								},
							],
						},
						{
							uid: U.phase,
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
					itemUid: U.owner,

					spaceUid: U.initial,
					position: {
						x: 0,
						y: 0,
					},
				});
				const material = yield* spawnItemFx({
					itemUid: U.temporary,

					spaceUid: U.initial,
					position: {
						x: 1,
						y: 0,
					},
				});
				const stored = yield* readRuntimeFx();
				const aging = yield* advanceItemSchedulesFx({
					stepStart: stored,
					runtime: stored,
				});
				const returned = {
					...stored,
					items: stored.items.map((item) =>
						item.id === material.id
							? {
									...item,
									location: board(2, material.location.space),
								}
							: item,
					),
				};
				const returnStep = yield* advanceItemSchedulesFx({
					stepStart: stored,
					runtime: returned,
				});
				return {
					material,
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
				resultStep.runtime.items.find((item) => item.id === result.material.id)?.schedule,
			).toEqual({
				[U.interval]: {
					remainingMs: 100,
				},
				[U.phase]: {
					remainingMs: 500,
				},
			});
			expect(
				resultStep.runtime.items.find((item) => item.id === result.material.id)
					?.counters?.[501]?.value,
			).toBe(1);
		}
	});
	it("explicitly removes a Board Clock owner without relocating its independent peers", () => {
		const base = createTemporaryMaterialLifecycleTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			start: {
				...base.start,
				currentSpaceUid: U.initial,
				initialSpaceUids: [
					...base.start.initialSpaceUids,
					U.initial,
				],
			},
			items: {
				...base.items,
				[U.temporary]: {
					...base.items[U.temporary],
					production: {
						lines: [
							{
								...createLine({
									uid: U.buffer,
									input: [
										{
											type: "materials",
											query: {
												distance: "far",
												selector: {
													type: "item",
													itemUid: U.residue,
												},
											},
											quantity: 1,
										},
									],
								}),
								uid: U.buffer,
								runtimeMs: 0,
								ui: "default",
							},
						],
					},
					interval: [
						{
							uid: U.phase,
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
					itemUid: U.owner,

					spaceUid: U.initial,
					position: {
						x: 0,
						y: 0,
					},
				});
				const material = yield* spawnItemFx({
					itemUid: U.temporary,

					spaceUid: U.initial,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* spawnItemFx({
					itemUid: U.residue,

					spaceUid: U.initial,
					position: {
						x: 2,
						y: 0,
					},
				});
				return {
					material,
					runtime: yield* tickClockFx(100),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === result.material.id)).toBe(false);
		expect(result.runtime.items.find((item) => item.item.uid === U.residue)).toMatchObject({
			location: {
				space: readSpaceInstanceIdFn({
					spaceUid: U.initial,
					spaces: result.runtime.spaces,
				}),
			},
		});
	});
});
