import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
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

const runFn = (config: ReturnType<typeof createInteractionTestConfig>, variant: number) =>
	Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const home = config.spaces.find(({ uid }) => uid === U.home);
				if (home === undefined) throw new Error("Move fixture has no home.");
				const origin =
					variant === 5
						? {
								x: 0,
								y: 0,
							}
						: {
								x: 1,
								y: 1,
							};
				home.board = [
					{
						itemUid: U.source,
						...origin,
					},
				];
				if (variant !== 5) {
					for (const [x, y] of [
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
					]) {
						if (variant !== 6 && x === 2 && y === 1) continue;
						home.board.push({
							itemUid: U.blocker,
							x,
							y,
						});
					}
				}
				if (variant === 0)
					home.board.push({
						itemUid: U.blocker,
						x: 4,
						y: 4,
					});
				if (variant > 0 && variant < 6)
					home.board.push({
						itemUid: U.target,
						x: variant === 5 ? 1 : 2,
						y: variant === 5 ? 0 : 1,
					});
				config.items[U.source].production = {
					lines: [
						{
							uid: 7001,
							title: "Move",
							runtimeMs: 0,
							input: [],
							ui: "default",
							outcome: tableFn(
								variant === 4
									? [
											move,
											move,
										]
									: [
											move,
										],
							),
						},
					],
				};
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const source = before.state.items.find(({ itemUid }) => itemUid === U.source);
				const target = before.state.items.find(({ itemUid }) => itemUid === U.target);
				if (source === undefined) throw new Error("Move fixture has no source.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: source.id,
							productionUid: 7001,
						},
					}).outcome.kind,
				).toBe("ok");
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				return {
					before,
					source,
					target,
					after: engine.readCheckpointFn(),
					events: z
						.array(
							z
								.object({
									type: z.string(),
								})
								.catchall(z.unknown()),
						)
						.parse(reply.events),
				};
			}),
		),
	);

it("moves the same runtime identity to the only legal close cell", async () => {
	const config = createInteractionTestConfig({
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
	});
	const result = await runFn(config, 0);
	expect(result.after.state.items.find(({ id }) => id === result.source.id)?.location).toEqual(
		locationFn(2, 1, result.source.location.space),
	);
	for (const type of [
		"item:moved",
		"item:placed",
	])
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type,
				itemId: result.source.id,
				previousLocation: locationFn(1, 1, result.source.location.space),
				location: locationFn(2, 1, result.source.location.space),
			}),
		);
});

it("interactions with an eligible occupied cell through the standard directional interaction", async () => {
	const config = createInteractionTestConfig({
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
	});
	const result = await runFn(config, 1);
	expect(result.target).toBeDefined();
	expect(
		result.after.state.items.some(
			({ id }) => id === result.source.id || id === result.target?.id,
		),
	).toBe(false);
	expect(result.after.state.items.find(({ itemUid }) => itemUid === U.result)?.location).toEqual(
		locationFn(2, 1, result.source.location.space),
	);
	expect(result.events).toContainEqual(
		expect.objectContaining({
			type: "item:interacted",
			sourceItemId: result.source.id,
			targetItemId: result.target?.id,
			via: "move",
		}),
	);
});

it("prefers the mover's explicit interaction over receiver-owned transport", async () => {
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
	const result = await runFn(config, 2);
	expect(result.after.state.items.some(({ id }) => id === result.source.id)).toBe(false);
	expect(
		result.after.state.items.find(({ id }) => id === result.target?.id)?.location.space,
	).toBe(result.source.location.space);
	expect(result.events).toContainEqual(
		expect.objectContaining({
			type: "item:interacted",
			on: "apply",
			via: "move",
		}),
	);
});

it("leaves the mover intact when a receiver's Previous Space is unavailable", async () => {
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
	const result = await runFn(config, 3);
	expect(result.before.state.previousSpace).toBeUndefined();
	expect(result.after.state.items).toEqual(result.before.state.items);
	expect(result.after.state.jobs).toMatchObject([
		{
			ownerItemId: result.source.id,
			remainingMs: 0,
		},
	]);
	expect(result.events).toEqual([]);
});

it("requeries a replaced target's receiver rule for a later sibling Move", async () => {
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
	const result = await runFn(config, 4);
	expect(result.events.filter(({ type }) => type === "item:interacted")).toHaveLength(2);
	const room = result.after.state.spaces.find(
		({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room7,
	);
	if (room === undefined) throw new Error("Replacement receiver did not initialize its target.");
	expect(result.after.state.items.find(({ id }) => id === result.source.id)?.location).toEqual(
		locationFn(1, 1, room.id),
	);
});

it("keeps a selected interaction's authored placement failure transactional", async () => {
	const config = createInteractionTestConfig({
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
	});
	const result = await runFn(config, 5);
	expect(result.after.state.items).toEqual(result.before.state.items);
	expect(result.after.state.jobs).toMatchObject([
		{
			ownerItemId: result.source.id,
			remainingMs: 0,
		},
	]);
	expect(result.events).toEqual([]);
});

it("blocks without changing the item when no empty or interactionable cell exists", async () => {
	const config = createInteractionTestConfig({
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
	});
	const result = await runFn(config, 6);
	expect(result.after.state.items.find(({ id }) => id === result.source.id)).toEqual(
		result.source,
	);
	expect(result.after.state.jobs).toMatchObject([
		{
			ownerItemId: result.source.id,
			remainingMs: 0,
		},
	]);
	expect(result.events).toEqual([]);
});
