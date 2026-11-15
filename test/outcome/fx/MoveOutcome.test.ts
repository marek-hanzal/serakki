import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";

const L = {
	noContact: 601,
	eligible: 602,
	explicitSource: 603,
	shadowedPortal: 604,
	unmatchedSource: 605,
	missingPrevious: 606,
	replaceTarget: 607,
	replacementPortal: 608,
	fullOutput: 609,
	surrounded: 610,
} as const;
const locationFn = (x: number, y: number, space: number) => ({
	space,
	position: {
		x,
		y,
	},
});
const move = {
	type: "move" as const,
};
const tableFn = (
	outcomes: readonly OutcomeSchema.Type[] = [
		move,
	],
) =>
	OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				roll: [
					{
						chance: 1,
						outcome: outcomes,
					},
				],
			},
		],
	});
const runMoveFx = (
	ownerItemId: number,
	outcomes: readonly OutcomeSchema.Type[] = [
		move,
	],
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const source = yield* readRuntimeItemByIdFx({
				runtime,
				itemId: ownerItemId,
			});
			const config = yield* GameConfigFx;
			const definitions = config.itemById.get(source.item.uid);
			if (definitions === undefined)
				return yield* Effect.die(new Error("Expected immutable Move definition."));
			const resolved = yield* resolveOutcomeTableFx({
				definitions,
				ownerItemId: source.id,
				origin: source.location,
				outcome: tableFn(outcomes),
			});
			const applied = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
			if (applied.type === "block") return yield* applied.error;
			const next = applied.runtime;
			return [
				applied,
				next,
				[
					{
						type: "outcome:applied" as const,
						originItemId: source.id,
						effects: applied.effects,
					},
				],
			] as const;
		}),
	);
const surroundFx = (free: readonly string[]) =>
	Effect.forEach(
		[
			[
				0,
				0,
			],
			[
				1,
				0,
			],
			[
				2,
				0,
			],
			[
				0,
				1,
			],
			[
				2,
				1,
			],
			[
				0,
				2,
			],
			[
				1,
				2,
			],
			[
				2,
				2,
			],
		] as const,
		([x, y]) =>
			free.includes(`${x},${y}`)
				? Effect.succeed(undefined)
				: spawnItemFx({
						itemUid: U.blocker,
						spaceUid: U.home,
						position: {
							x: x,
							y: y,
						},
					}),
	);

describe("Move outcome", () => {
	it("moves the same runtime identity to the only legal close cell", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 1,
					},
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					itemUid: U.blocker,
					spaceUid: U.home,
					position: {
						x: 4,
						y: 4,
					},
				});
				const candidates = yield* createItemQueryCandidatesFx(yield* readRuntimeFx());
				yield* runMoveFx(source.id).pipe(
					Effect.provideService(ItemQueryCandidatesFx, candidates),
				);
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						board: {
							width: 5,
							height: 5,
						},
						rule: {
							uid: L.noContact,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: U.target,
							},
							dragged: {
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
							receiver: {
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
														type: "replace",
														itemUid: U.result,
													},
												],
											},
										],
									},
								],
							},
						},
					}),
				}),
			),
		);
		const moved = result.transition.runtime.items.find((item) => item.id === result.source.id)!;
		expect(moved.location).toEqual(locationFn(2, 1, result.source.location.space));
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:moved",
				itemId: result.source.id,
				previousLocation: locationFn(1, 1, result.source.location.space),
				location: locationFn(2, 1, result.source.location.space),
			}),
		);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:placed",
				itemId: result.source.id,
				previousLocation: locationFn(1, 1, result.source.location.space),
				location: locationFn(2, 1, result.source.location.space),
			}),
		);
	});

	it("interactions with an eligible occupied cell through the standard directional interaction", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 1,
					},
				});
				yield* surroundFx([
					"2,1",
				]);
				const target = yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 2,
						y: 1,
					},
				});
				yield* runMoveFx(source.id);
				return {
					...(yield* (yield* CommittedTransitionsFx).read),
					source,
					target,
				};
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							uid: L.eligible,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: U.target,
							},
							dragged: {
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
							receiver: {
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
														type: "replace",
														itemUid: U.result,
													},
												],
											},
										],
									},
								],
							},
						},
					}),
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === result.source.id)).toBe(false);
		expect(result.runtime.items.some((item) => item.id === result.target.id)).toBe(false);
		expect(result.runtime.items.find((item) => item.item.uid === U.result)?.location).toEqual(
			locationFn(2, 1, result.source.location.space),
		);
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:moved",
				itemId: result.source.id,
				previousLocation: locationFn(1, 1, result.source.location.space),
				location: locationFn(2, 1, result.source.location.space),
			}),
		);
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:interacted",
				sourceItemId: result.source.id,
				targetItemId: result.target.id,
				via: "move",
			}),
		);
	});

	it("prefers the mover's explicit interaction over receiver-owned transport", () => {
		const config = createInteractionTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				uid: L.explicitSource,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: U.target,
				},
				dragged: {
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
		});
		config.items[U.target].interactions = [
			{
				uid: L.shadowedPortal,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: {
												type: "space",
												spaceUid: U.room7,
											},
										},
									],
								},
							],
						},
					],
				},
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 1,
					},
				});
				yield* surroundFx([
					"2,1",
				]);
				const target = yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 2,
						y: 1,
					},
				});
				yield* runMoveFx(source.id);
				return {
					...(yield* (yield* CommittedTransitionsFx).read),
					source,
					target,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === result.source.id)).toBe(false);
		expect(
			result.runtime.items.find((item) => item.id === result.target.id)?.location,
		).toMatchObject({
			space: result.source.location.space,
		});
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:interacted",
				on: "apply",
				via: "move",
			}),
		);
	});

	it("leaves the mover intact when a receiver's Previous Space is unavailable", () => {
		const config = createInteractionTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				uid: L.unmatchedSource,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: U.result,
				},
				dragged: {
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
		});
		config.items[U.target].interactions = [
			{
				uid: L.missingPrevious,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: "previous",
										},
									],
								},
							],
						},
					],
				},
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 1,
					},
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 2,
						y: 1,
					},
				});
				const attempt = yield* Effect.result(runMoveFx(source.id));
				expect(attempt).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "DropDestinationUnavailableError",
						reason: "missing-previous",
					},
				});
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.transition.runtime.items.find((item) => item.id === result.source.id)).toBe(
			result.source,
		);
		expect(result.transition.events).toEqual([]);
	});

	it("requeries a replaced target's receiver rule for a later sibling Move", () => {
		const config = createInteractionTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				uid: L.replaceTarget,
				on: "receive" as const,
				selector: {
					type: "item",
					itemUid: U.source,
				},
				receiver: {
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
											type: "replace",
											itemUid: U.result,
										},
									],
								},
							],
						},
					],
				},
			},
		});
		config.items[U.target].interactions = config.items[U.source].interactions;
		delete config.items[U.source].interactions;

		config.items[U.result].interactions = [
			{
				uid: L.replacementPortal,
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: {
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
											type: "item",
											subject: "self",
											placement: "drop",
											destination: {
												type: "space",
												spaceUid: U.room7,
											},
										},
									],
								},
							],
						},
					],
				},
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 1,
					},
				});
				yield* surroundFx([
					"2,1",
				]);
				const target = yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 2,
						y: 1,
					},
				});
				yield* runMoveFx(source.id, [
					move,
					move,
				]);
				return {
					...(yield* (yield* CommittedTransitionsFx).read),
					source,
					target,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.events.filter((event) => event.type === "item:interacted")).toHaveLength(2);
		expect(result.runtime.items.find((item) => item.id === result.source.id)?.location).toEqual(
			{
				...locationFn(1, 1, result.source.location.space),
				space: readSpaceInstanceIdFn({
					spaces: result.runtime.spaces,
					spaceUid: U.room7,
				}),
			},
		);
	});

	it("keeps a selected interaction's authored placement failure transactional", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				const attempt = yield* Effect.result(runMoveFx(source.id));
				return {
					attempt,
					before,
					after: yield* transitions.read,
				};
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						board: {
							width: 2,
							height: 1,
						},
						rule: {
							uid: L.fullOutput,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: U.target,
							},
							dragged: {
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
							receiver: InteractionBranchSchema.parse(
								tableFn([
									{
										subject: "item" as const,
										type: "item",
										itemUid: U.output,
										quantity: {
											min: 2,
											max: 2,
										},
										placement: "drop",
									},
								]),
							),
						},
					}),
				}),
			),
		);
		expect(result.attempt).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "PlacementUnavailableError",
			},
		});
		expect(result.after).toBe(result.before);
	});

	it("blocks without changing the item when no empty or interactionable cell exists", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 1,
					},
				});
				yield* surroundFx([]);
				const applied = yield* Effect.result(runMoveFx(source.id));
				expect(applied).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "MoveBlockedError",
						reason: "no-route",
					},
				});
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							uid: L.surrounded,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: U.target,
							},
							dragged: {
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
					}),
				}),
			),
		);
		expect(result.transition.runtime.items.find((item) => item.id === result.source.id)).toBe(
			result.source,
		);
		expect(result.transition.events).toEqual([]);
	});
});
