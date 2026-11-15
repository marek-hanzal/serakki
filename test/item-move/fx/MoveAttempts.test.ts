import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";

const locationFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
const move = {
	type: "move" as const,
	target: {
		type: "item" as const,
		itemUid: U.target,
	},
};
const configFn = (width: number) => {
	const config = createInteractionTestConfig({
		board: {
			width,
			height: 1,
		},
		rule: {
			uid: 601,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
		},
	});
	delete config.items[U.source].interactions;
	return config;
};
const attemptFx = (ownerItemId: number, outcomes: readonly OutcomeSchema.Type[]) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const owner = runtime.items.find(({ id }) => id === ownerItemId)!;

			const applied: RuntimeFactResult = yield* attemptOutcomePlanFx({
				definitions: owner.item,
				subject: owner,
				origin: owner.location,
				outcome: {
					type: "sequence",
					outcome: [
						...outcomes,
					],
				},
				runtime,
			});
			return [
				applied,
				applied.runtime,
				applied.facts,
			] as const;
		}),
	);
const spawnFx = (targetX: number) =>
	Effect.gen(function* () {
		const mover = yield* spawnItemFx({
			itemUid: U.source,
			spaceUid: U.home,
			position: {
				x: 0,
				y: 0,
			},
		});
		const goal = yield* spawnItemFx({
			itemUid: U.target,
			spaceUid: U.home,
			position: {
				x: targetX,
				y: 0,
			},
		});
		return {
			mover,
			goal,
		};
	});

describe("Move Outcome routing and atomic attempts", () => {
	it("approaches another instance of its own definition only within its exact current Space", () => {
		const config = configFn(6);
		Effect.runSync(
			Effect.gen(function* () {
				const mover = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 5,
						y: 0,
					},
				});
				const remoteTwin = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.remote,
					position: {
						x: 1,
						y: 0,
					},
				});
				const remote = remoteTwin.location;
				yield* attemptFx(mover.id, [
					{
						...move,
						target: {
							type: "item",
							itemUid: U.source,
						},
					},
				]);
				const runtime = yield* readRuntimeFx();
				expect(runtime.items.find(({ id }) => id === mover.id)?.location).toEqual(
					locationFn(mover.location.space, 1),
				);
				expect(runtime.items.find(({ id }) => id === remoteTwin.id)?.location).toEqual(
					remote,
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("blocks on a real Board occupant until complete Production consumption frees its cell", () => {
		const config = configFn(3);

		config.items[U.target].production = {
			lines: [
				ProductionLineSchema.parse({
					...ProductionLineSchema.parse({
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 0,
						uid: 602,
						title: "Receive fuel",
						input: [
							{
								type: "materials",
								quantity: 1,
								query: {
									selector: {
										type: "item",
										itemUid: U.output,
									},
									distance: "close",
								},
							},
						],
					}),
					uid: 603,
					runtimeMs: 100,
				}),
			],
		};
		Effect.runSync(
			Effect.gen(function* () {
				const { mover, goal } = yield* spawnFx(2);
				const fuel = yield* spawnItemFx({
					itemUid: U.output,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const blocked: RuntimeFactResult = yield* attemptFx(mover.id, [
					move,
				]);
				expect(blocked.facts).toEqual([]);
				expect(blocked.runtime.items.find(({ id }) => id === mover.id)?.location).toEqual(
					locationFn(mover.location.space, 0),
				);
				yield* startLineFx({
					ownerItemId: goal.id,
					productionUid: 603,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				expect((yield* readRuntimeFx()).items.some(({ id }) => id === fuel.id)).toBe(false);
				yield* attemptFx(mover.id, [
					move,
				]);
				const moved = (yield* readRuntimeFx()).items.find(({ id }) => id === mover.id);
				expect(moved?.location).toEqual(locationFn(mover.location.space, 1));
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("uses the current Move selector on every invocation without retaining a destination", () =>
		Effect.runSync(
			Effect.gen(function* () {
				const { mover } = yield* spawnFx(5);
				yield* attemptFx(mover.id, [
					move,
				]);
				expect(
					(yield* readRuntimeFx()).items.find(({ id }) => id === mover.id)?.location,
				).toEqual(locationFn(mover.location.space, 1));
				yield* spawnItemFx({
					itemUid: U.output,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const before = yield* readRuntimeFx();
				const changed = yield* attemptFx(mover.id, [
					{
						...move,
						target: {
							type: "any",
						},
					},
				]);
				expect(changed.facts).toEqual([]);
				expect(changed.runtime).toBe(before);
				yield* attemptFx(mover.id, [
					move,
				]);
				expect(
					(yield* readRuntimeFx()).items.find(({ id }) => id === mover.id)?.location,
				).toEqual(locationFn(mover.location.space, 2));
			}).pipe(
				useGameFx({
					config: configFn(6),
				}),
			),
		));

	it("rolls back the complete attempt when Move or a later sibling blocks", () => {
		for (const scenario of [
			{
				targetX: 1,
				outcomes: [
					move,
				],
			},
			{
				targetX: 2,
				outcomes: [
					move,
					{
						type: "item" as const,
						subject: "item" as const,
						placement: "drop" as const,
						itemUid: U.output,
						quantity: {
							min: 5,
							max: 5,
						},
					},
				],
			},
			{
				targetX: 2,
				outcomes: [
					move,
					move,
				],
			},
		])
			Effect.runSync(
				Effect.gen(function* () {
					const { mover } = yield* spawnFx(scenario.targetX);
					const before = yield* readRuntimeFx();
					const result: RuntimeFactResult = yield* attemptFx(mover.id, scenario.outcomes);
					expect(result.runtime).toBe(before);
					expect(result.facts).toEqual([]);
					const currentMover = result.runtime.items.find(({ id }) => id === mover.id)!;
					expect(currentMover.location).toEqual(locationFn(mover.location.space, 0));
					expect(result.runtime.items.some(({ item }) => item.uid === U.output)).toBe(
						false,
					);
				}).pipe(
					useGameFx({
						config: configFn(scenario.targetX + 1),
					}),
				),
			);
	});

	it("blocks a held Self before movement and prevents later sibling effects", () =>
		Effect.runSync(
			Effect.gen(function* () {
				const { mover: source } = yield* spawnFx(2);
				yield* holdItemFx({
					itemId: source.id,
					itemUid: source.item.uid,
					location: source.location,
				});
				const before = yield* readRuntimeFx();
				const result: RuntimeFactResult = yield* attemptFx(source.id, [
					move,
					{
						type: "remove",
					},
				]);
				expect(result.runtime).toBe(before);
				expect(result.facts).toEqual([]);
			}).pipe(
				useGameFx({
					config: configFn(3),
				}),
			),
		));
});
