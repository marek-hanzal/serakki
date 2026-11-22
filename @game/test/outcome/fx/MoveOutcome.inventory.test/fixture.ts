import type { z } from "zod";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { tableFn, eventsFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

export const InventoryMoveUids = {
	source: 11,
	target: 12,
	output: 14,
	portal: 17,
	cleared: 104,
	room: 107,
	walk: 801,
	targetInteraction: 601,
	portalInteraction: 602,
} as const;
const L = InventoryMoveUids;
export const output = {
	subject: "item" as const,
	type: "item",
	itemUid: L.output,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
} satisfies z.infer<typeof OutcomeSchema>;
/** The target resets the walker's home, emits output, then drops the walker. */
export const reset = {
	type: "space-reset",
	spaceUid: L.cleared,
	targetSpaceUid: L.cleared,
} satisfies z.infer<typeof OutcomeSchema>;
export const selfDrop = {
	type: "item",
	subject: "self",
	placement: "drop",
} satisfies z.infer<typeof OutcomeSchema>;

/**
 * The walker Moves twice from the cleared home: into the portal, which drops it into its fresh
 * Inventory, then into the target authored in that Inventory, which reacts with `dragged`.
 */
export const configFn = (
	dragged: z.infer<typeof InteractionBranchSchema> = {
		type: "roll",
		roll: [
			{
				chance: 100,
				outcome: [
					reset,
					output,
				],
			},
			{
				chance: 100,
				outcome: [
					selfDrop,
				],
			},
		],
	},
	targetConditions: createTestConfigFn.Item["conditions"] = [],
) =>
	createTestConfigFn({
		items: [
			{
				uid: L.source,
				production: {
					lines: [
						{
							uid: L.walk,
							title: "Walk",
							runtimeMs: 0,
							input: [],
							ui: "default",
							outcome: tableFn([
								{
									type: "move",
								},
								{
									type: "move",
								},
							]),
						},
					],
				},
			},
			{
				uid: L.target,
				conditions: targetConditions,
				interactions: [
					{
						uid: L.targetInteraction,
						on: "receive",
						selector: {
							type: "item",
							itemUid: L.source,
						},
						dragged,
						receiver: tableFn([
							{
								type: "remove",
							},
						]),
					},
				],
			},
			{
				uid: L.output,
			},
			{
				uid: L.portal,
				interactions: [
					{
						uid: L.portalInteraction,
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: tableFn([
							{
								...selfDrop,
								destination: {
									type: "inventory",
									spaceUid: L.room,
									owner: "interaction-target",
								},
							},
						]),
					},
				],
			},
		],
		spaces: [
			{
				uid: L.room,
				width: 2,
				height: 1,
				board: [
					{
						itemUid: L.target,
						x: 0,
						y: 0,
					},
				],
			},
			{
				uid: L.cleared,
				width: 2,
				height: 1,
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: L.cleared,
			initialSpaceUids: [
				L.cleared,
			],
		},
	});

/** Spawns the walker beside the portal, completes the walk, and restores the result once. */
export const walkFx = Effect.fn(function* (config: ReturnType<typeof configFn>) {
	const prepared = prepareGameConfigFn(config);
	const engine = yield* createStartedEngineFixtureFx({
		config: prepared,
	});
	const home = engine
		.readCheckpointFn()
		.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === L.cleared,
		);
	if (home === undefined) throw new Error("Move Inventory fixture lost its initialized home.");
	const source = engine.spawnFn(L.source, 0, 0, home.id);
	const portal = engine.spawnFn(L.portal, 1, 0, home.id);
	engine.resultFn(engine.startLineFn(source.id, L.walk));
	const reply = engine.advanceFn();
	engine.resultFn(reply);
	const checkpoint = engine.readCheckpointFn();
	const restored = yield* createEngineFixtureFx({
		config: prepared,
		initial: {
			kind: "restore",
			checkpoint,
		},
	});
	return {
		source,
		portal,
		state: checkpoint.state,
		hydrated: restored.readCheckpointFn(),
		checkpoint,
		events: eventsFn(reply.events),
	};
});
