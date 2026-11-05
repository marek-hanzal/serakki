import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { applyMoveOutcomeFx } from "~/outcome/fx/applyMoveOutcomeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { releaseItemMovementFx } from "~/item-interaction/fx/releaseItemMovementFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

import { locationFn, moveFx, configFn, acquireFx } from "./ItemMovementHold.test/fixture";

describe("player movement hold", () => {
	it("keeps the canonical cell, skips the whole held Move pulse and resumes after release", () => {
		const config = configFn();
		config.items.source.interval = {
			intervalMs: 100,
			lines: [
				{
					lineUid: "wander",
					weight: 1,
				},
			],
		};
		config.items.source.lines = [
			{
				...constantLineConditions,
				uid: "wander",
				title: "Wander",

				enable: "condition:always",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							...constantOutcomeConditions,
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "move",
											...constantOutcomeConditions,
										},
										{
											subject: "item" as const,
											type: "item",
											itemUid: "output",
											quantity: {
												min: 1,
												max: 1,
											},
											placement: "drop",
											...constantOutcomeConditions,
										},
									],
								},
							],
						},
					],
				},
			},
		];
		config.items.source.production = undefined;
		config.items.source.interval!.lines = [
			{
				lineUid: "wander",
				weight: 1,
			},
		];
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "held",
					itemUid: "source",
					location: locationFn(0),
				});
				const hold = yield* acquireFx(source.id, 0);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const held = yield* (yield* RuntimeFx).read;
				expect(held.items.find((item) => item.id === source.id)?.location).toEqual(
					source.location,
				);
				expect(held.items.some((item) => item.item.uid === "output")).toBe(false);
				expect(held.items.find((item) => item.id === source.id)?.movementHoldId).toBe(
					hold.holdId,
				);
				yield* releaseItemMovementFx(hold);
				yield* moveFx(source.id);
				expect((yield* (yield* RuntimeFx).read).items[0]?.location).toEqual(locationFn(1));
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("retires a held target through Replace and gives its successor no gesture hold", () => {
		const config = configFn();
		config.meta.board = {
			width: 2,
			height: 1,
		};
		for (const space of config.spaces) Object.assign(space, config.meta.board);
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "incoming",
					itemUid: "source",
					location: locationFn(0),
				});
				const target = yield* spawnItemFx({
					id: "held",
					itemUid: "target",
					location: locationFn(1),
				});
				const hold = yield* acquireFx(target.id, 1);
				const pending = {
					type: "move" as const,
					ownerItemId: target.id,
					ownerItemUid: target.item.uid,
				};
				yield* moveFx("incoming");
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const replaced = transition.runtime.items.find(
					(item) => item.item.uid === "result",
				);
				expect(transition.runtime.items.some((item) => item.id === target.id)).toBe(false);
				expect(replaced).toMatchObject({
					item: {
						uid: "result",
					},
					location: target.location,
				});
				expect(replaced?.movementHoldId).toBeUndefined();
				expect(transition.runtime.items.some((item) => item.id === "incoming")).toBe(false);
				expect(transition.events).toContainEqual(
					expect.objectContaining({
						type: "item:interacted",
						targetItemId: target.id,
						via: "move",
					}),
				);
				// A resolved Self keeps its original identity after the earlier interaction retired it.
				yield* modifyRuntimeFx((runtime) =>
					applyMoveOutcomeFx({
						runtime,
						outcome: pending,
					}).pipe(
						Effect.map(
							(moved) =>
								[
									undefined,
									moved.runtime,
									moved.facts,
								] as const,
						),
					),
				);
				expect((yield* (yield* RuntimeFx).read).items[0]).toBe(replaced);
				yield* releaseItemMovementFx(hold);
				if (replaced === undefined) throw new Error("Expected a fresh successor.");
				yield* moveFx(replaced.id);
				expect((yield* (yield* RuntimeFx).read).items[0]?.location).toEqual(locationFn(0));
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("does not protect a held target from interaction removal or resurrect it during cleanup", () => {
		const config = createInteractionTestConfig({
			lines: [
				{
					uid: "interaction-line:a651187b1dc52798f0747d50:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
				{
					uid: "interaction-line:a651187b1dc52798f0747d50:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
			],
			board: {
				width: 2,
				height: 1,
			},
			rule: {
				uid: "interaction:a651187b1dc52798f0747d50",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:a651187b1dc52798f0747d50:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:a651187b1dc52798f0747d50:target",
						weight: 1,
					},
				],
			},
		});
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "incoming",
					itemUid: "source",
					location: locationFn(0),
				});
				yield* spawnItemFx({
					id: "held",
					itemUid: "target",
					location: locationFn(1),
				});
				const hold = yield* acquireFx("held", 1);
				yield* moveFx("incoming");
				yield* releaseItemMovementFx(hold);
				expect((yield* (yield* RuntimeFx).read).items).toEqual([]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("never restores a pointer hold from a save", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "held",
					itemUid: "source",
					location: locationFn(0),
				});
				yield* acquireFx("held", 0);
				const state = fromRuntimeFn({
					runtime: yield* (yield* RuntimeFx).read,
				});
				expect(state.items[0]).not.toHaveProperty("movementHoldId");
				const hydrated = yield* fromStateFx({
					state,
				});
				expect(hydrated.items[0]?.movementHoldId).toBeUndefined();
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
	});
});
