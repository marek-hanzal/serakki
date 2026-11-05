import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { constantConditions } from "~test/condition/support/constantConditions";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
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
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const locationFn = (x: number, y: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});
const move = {
	type: "move" as const,
	...constantOutcomeConditions,
};
const tableFn = (
	outcomes: readonly OutcomeSchema.Type[] = [
		move,
	],
) =>
	OutcomeTableSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				...constantOutcomeConditions,
				roll: [
					{
						chance: 1,
						outcome: outcomes,
					},
				],
			},
		],
	});
const runMoveFx = () =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveOutcomeTableFx({
				definitions: {
					uid: "moving",
					...constantConditions,
				},
				ownerItemId: "moving",
				origin: locationFn(1, 1),
				outcome: tableFn(),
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
						originItemId: "moving",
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
						id: `blocker:${x}:${y}`,
						itemUid: "blocker",
						location: locationFn(x, y),
					}),
	);

describe("Move outcome", () => {
	it("moves the same runtime identity to the only legal close cell", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* runMoveFx();
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						lines: [
							{
								uid: "interaction-line:ff0dd005b78f3c92d0812611:target",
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
															type: "replace",
															itemUid: "result",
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
								uid: "interaction-line:ff0dd005b78f3c92d0812611:dragged",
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
							width: 3,
							height: 3,
						},
						rule: {
							uid: "interaction:ff0dd005b78f3c92d0812611",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "interaction-line:ff0dd005b78f3c92d0812611:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "interaction-line:ff0dd005b78f3c92d0812611:target",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		const moved = result.transition.runtime.items.find((item) => item.id === "moving")!;
		expect(moved.location).toEqual(locationFn(2, 1));
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:moved",
				itemId: "moving",
				previousLocation: locationFn(1, 1),
				location: locationFn(2, 1),
			}),
		);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:placed",
				itemId: "moving",
				previousLocation: locationFn(1, 1),
				location: locationFn(2, 1),
			}),
		);
	});

	it("interactions with an eligible occupied cell through the standard directional interaction", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "prey",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						lines: [
							{
								uid: "interaction-line:771412ce39e58419fcf6ad0a:target",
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
															type: "replace",
															itemUid: "result",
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
								uid: "interaction-line:771412ce39e58419fcf6ad0a:dragged",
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
							width: 3,
							height: 3,
						},
						rule: {
							uid: "interaction:771412ce39e58419fcf6ad0a",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "interaction-line:771412ce39e58419fcf6ad0a:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "interaction-line:771412ce39e58419fcf6ad0a:target",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === "moving")).toBe(false);
		expect(result.runtime.items.some((item) => item.id === "prey")).toBe(false);
		expect(result.runtime.items.find((item) => item.item.uid === "result")?.location).toEqual(
			locationFn(2, 1),
		);
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:moved",
				itemId: "moving",
				previousLocation: locationFn(1, 1),
				location: locationFn(2, 1),
			}),
		);
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:interacted",
				sourceItemId: "moving",
				targetItemId: "prey",
				via: "move",
			}),
		);
	});

	it("prefers the mover's explicit interaction over receiver-owned transport", () => {
		const config = createInteractionTestConfig({
			lines: [
				{
					uid: "interaction-line:de3fb8add23d88cff104fa32:dragged",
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
				width: 3,
				height: 3,
			},
			rule: {
				uid: "interaction:de3fb8add23d88cff104fa32",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:de3fb8add23d88cff104fa32:dragged",
						weight: 1,
					},
				],
			},
		});
		config.items.target.interactions = [
			{
				uid: "interaction:defcdce9298144b18cd91ec3",
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "interaction-line:defcdce9298144b18cd91ec3:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.target.lines.push({
			uid: "interaction-line:defcdce9298144b18cd91ec3:dragged",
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
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: "room-7",
										},
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "portal",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === "moving")).toBe(false);
		expect(result.runtime.items.find((item) => item.id === "portal")?.location).toMatchObject({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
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
			lines: [
				{
					uid: "interaction-line:7c6f06e3bf99e2602fbf50fa:dragged",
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
				width: 3,
				height: 3,
			},
			rule: {
				uid: "interaction:7c6f06e3bf99e2602fbf50fa",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "result",
				},
				dragged: [
					{
						lineUid: "interaction-line:7c6f06e3bf99e2602fbf50fa:dragged",
						weight: 1,
					},
				],
			},
		});
		config.items.target.interactions = [
			{
				uid: "interaction:c2f29fe0e388e213c7502662",
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "interaction-line:c2f29fe0e388e213c7502662:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.target.lines.push({
			uid: "interaction-line:c2f29fe0e388e213c7502662:dragged",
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
										type: "item",
										subject: "self",
										placement: "drop",
										destination: "previous",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "portal",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				const attempt = yield* Effect.result(runMoveFx());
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
		expect(result.transition.runtime.items.find((item) => item.id === "moving")).toBe(
			result.source,
		);
		expect(result.transition.events).toEqual([]);
	});

	it("can visit a replaced target's different receiver-owned rule in a nested Move", () => {
		const config = createInteractionTestConfig({
			lines: [
				{
					uid: "interaction-line:dab0fe8e7bf15bc96abf85dd:target",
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
												type: "replace",
												itemUid: "result",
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
					uid: "interaction-line:dab0fe8e7bf15bc96abf85dd:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: OutcomeTableSchema.parse({
						type: "roll-set",
						sets: readOutcomeSetsFn(tableFn()).map((set) => ({
							...set,
							roll: [
								...readOutcomeRollsFn(set),
							],
						})),
					}),
				},
			],
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				uid: "interaction:dab0fe8e7bf15bc96abf85dd",
				on: "receive" as const,
				selector: {
					type: "item",
					itemUid: "source",
				},
				dragged: [
					{
						lineUid: "interaction-line:dab0fe8e7bf15bc96abf85dd:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:dab0fe8e7bf15bc96abf85dd:target",
						weight: 1,
					},
				],
			},
		});
		config.items.target.interactions = config.items.source.interactions;
		config.items.target.lines = config.items.source.lines;
		delete config.items.source.interactions;
		config.items.source.lines = [];
		config.items.result.interactions = [
			{
				uid: "interaction:f0d742404f098741c987776b",
				on: "receive" as const,
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "interaction-line:f0d742404f098741c987776b:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.result.lines.push({
			uid: "interaction-line:f0d742404f098741c987776b:dragged",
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
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: "room-7",
										},
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "portal",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.events.filter((event) => event.type === "item:interacted")).toHaveLength(2);
		expect(result.runtime.items.find((item) => item.id === "moving")?.location).toEqual({
			...locationFn(1, 1),
			space: readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		});
	});

	it("keeps a selected interaction's authored placement failure transactional", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(0, 0),
				});
				yield* spawnItemFx({
					id: "prey",
					itemUid: "target",
					location: locationFn(1, 0),
				});
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				const attempt = yield* Effect.result(runMoveFx());
				return {
					attempt,
					before,
					after: yield* transitions.read,
				};
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						lines: [
							{
								uid: "interaction-line:d411c50ad94ff03290516df8:target",
								title: "target Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: tableFn([
									{
										subject: "item" as const,
										type: "item",
										itemUid: "output",
										quantity: {
											min: 2,
											max: 2,
										},
										placement: "drop",
										...constantOutcomeConditions,
									},
								]),
							},
							{
								uid: "interaction-line:d411c50ad94ff03290516df8:dragged",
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
							uid: "interaction:d411c50ad94ff03290516df8",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "interaction-line:d411c50ad94ff03290516df8:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "interaction-line:d411c50ad94ff03290516df8:target",
									weight: 1,
								},
							],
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
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([]);
				const applied = yield* Effect.result(runMoveFx());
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
						lines: [
							{
								uid: "interaction-line:3e5259138379966f51bca538:dragged",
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
							width: 3,
							height: 3,
						},
						rule: {
							uid: "interaction:3e5259138379966f51bca538",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "interaction-line:3e5259138379966f51bca538:dragged",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		expect(result.transition.runtime.items.find((item) => item.id === "moving")).toBe(
			result.source,
		);
		expect(result.transition.events).toEqual([]);
	});

	it("advances the cursor for distinct nested use interactions without reentering either pair", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
					"1,2",
				]);
				yield* spawnItemFx({
					id: "target-live",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* spawnItemFx({
					id: "target-nested",
					itemUid: "target",
					location: locationFn(1, 2),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: createInteractionTestConfig({
						lines: [
							{
								uid: "interaction-line:5c85757919787e1ac31f58a2:dragged",
								title: "dragged Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: OutcomeTableSchema.parse({
									type: "roll-set",
									sets: readOutcomeSetsFn(tableFn()).map((set) => ({
										...set,
										roll: [
											...readOutcomeRollsFn(set),
											{
												chance: 1,
												outcome: [
													{
														type: "item",
														subject: "self",
														placement: "drop",
														enable: "condition:always",
														disable: "condition:never",
													},
												],
											},
										],
									})),
								}),
							},
						],
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							uid: "interaction:5c85757919787e1ac31f58a2",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "interaction-line:5c85757919787e1ac31f58a2:dragged",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		expect(result.events.filter((event) => event.type === "item:interacted")).toHaveLength(2);
		expect(result.runtime.items.find((item) => item.id === "moving")?.interactionSequence).toBe(
			2,
		);
	});
});
