import { Skb2 } from "~/engine-worker/constant/Skb2";
import { timeConditions } from "~test/condition/support/timeConditions";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import { NativeDropItemResultSchema } from "~/engine-worker/schema/NativeDropItemResultSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import type { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const DropItemTestUids = {
	water: 11,
	stone: 12,
	portal: 13,
	home: 21,
	remote: 22,
	missingRoom: 23,
	atmosphere: 31,
	hero: 41,
	waterArtwork: 51,
	stoneArtwork: 52,
	waterMaterial: 61,
	stoneMaterial: 62,
	apply: 201,
	waterTime: {
		daytime: 1001,
		daytimeRuleSet: 1002,
		nighttime: 1003,
		nighttimeRuleSet: 1004,
	},
	stoneTime: {
		daytime: 1011,
		daytimeRuleSet: 1012,
		nighttime: 1013,
		nighttimeRuleSet: 1014,
	},
} as const;
const U = DropItemTestUids;

export const configInput = {
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.waterMaterial, U.waterArtwork, "artwork:water"),
		createTestMaterial(U.stoneMaterial, U.stoneArtwork, "artwork:stone"),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: U.hero,
	},
	meta: {
		id: "game:drop-item",
		title: "Drop item",
		defaultSpaceSize: {
			width: 3,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: {
		[U.water]: {
			ui: "detail",
			trigger: "open",
			...timeConditions(U.waterTime),
			uid: U.water,
			title: "Water",
			description: "Water",
			artwork: {
				scale: 0.8,
				materialUid: U.waterMaterial,
			},
		},
		[U.stone]: {
			ui: "detail",
			trigger: "open",
			...timeConditions(U.stoneTime),
			uid: U.stone,
			title: "Stone",
			description: "Stone",
			artwork: {
				scale: 0.8,
				materialUid: U.stoneMaterial,
			},
		},
	},
	spaces: [
		{
			uid: U.home,
			title: "home",
			width: 3,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		},
		{
			uid: U.remote,
			title: "remote",
			width: 3,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
} as const;

export const config = GameConfigSchema.parse(configInput);

export const interactionConfig = GameConfigSchema.parse({
	...configInput,
	counters: [],
	meta: {
		...configInput.meta,
		id: "game:drop-item-apply-receive",
	},
	items: {
		...configInput.items,
		[U.water]: {
			...configInput.items[U.water],
			interactions: [
				{
					uid: U.apply,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.stone,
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
			],
		},
	},
	groups: [],
});

export const sourceLocation = (space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x: 0,
		y: 0,
	},
});
export const emptyLocation = (space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x: 2,
		y: 1,
	},
});
export const occupiedLocation = (space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x: 1,
		y: 0,
	},
});

export const exactReferenceFn = (item: StateItemSchema.Type) => ({
	itemId: item.id,
	revision: item.revision,
	location: item.location,
});
export const semanticReferenceFn = (item: StateItemSchema.Type) => ({
	itemId: item.id,
	itemUid: item.itemUid,
	location: item.location,
});

/** One real C++ owner; helpers issue only finite commands and explicit cold reads. */
export const createDropFixtureFx = Effect.fn("createDropFixtureFx")(function* (
	gameConfig: GameConfigSchema.Type = config,
	checkpoint?: CheckpointSchema.Type,
) {
	const fixture = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(gameConfig),
		...(checkpoint === undefined
			? {}
			: {
					initial: {
						kind: "restore" as const,
						checkpoint,
					},
				}),
	});
	if (checkpoint === undefined)
		assert.equal(
			fixture.commandFn({
				op: "game.start",
				payload: {},
			}).outcome.kind,
			"ok",
		);
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			assert.deepEqual(fixture.binding.decodeFn(fixture.engine.inspectWorld()), {
				engine: "engine",
				worldIntegrity: true,
			});
		}),
	);
	const resultFn = (reply: NativeCommandReplySchema.Type) => {
		assert.equal(reply.outcome.kind, "ok");
		if (reply.outcome.kind !== "ok") throw new Error("Synthetic finite command was refused.");
		return reply.outcome.result;
	};
	const viewFn = (previousBoard: EngineWorkerViewSchema.Type["board"] = null) =>
		z
			.object({
				view: EngineWorkerViewSchema,
			})
			.parse(
				fixture.binding.decodeFn(
					fixture.engine.query(
						fixture.binding.encodeFn({
							op: Skb2.Query["publication.read"],
							payload: {
								previousBoard: previousBoard && {
									boardEpoch: previousBoard.boardEpoch,
									space: previousBoard.space,
									actors: previousBoard.actors.map(
										({ id, itemUid, materialUid }) => [
											id,
											itemUid,
											materialUid,
										],
									),
								},
							},
						}),
					),
				),
			).view;
	let nextInteractionId = 1;
	return {
		...fixture,
		resultFn,
		spawnFn: (
			itemUid: number,
			x: number,
			y = 0,
			space = fixture.readCheckpointFn().state.currentSpace,
		) =>
			StateItemSchema.parse(
				resultFn(
					fixture.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid,
							origin: {
								space,
								position: {
									x,
									y,
								},
							},
						},
					}),
				),
			),
		dropFn: (command: DropItemCommand) => {
			const reply = fixture.commandFn({
				op: "interaction.drop",
				payload: command,
			});
			return {
				reply,
				result: NativeDropItemResultSchema.parse(resultFn(reply)),
			};
		},
		holdFn: (item: StateItemSchema.Type) =>
			z
				.strictObject({
					itemId: z.number(),
					holdId: z.number(),
				})
				.parse(
					resultFn(
						fixture.commandFn({
							op: "interaction.hold",
							payload: semanticReferenceFn(item),
						}),
					),
				),
		queryFn: (op: keyof typeof Skb2.Query, payload: unknown = {}) =>
			fixture.binding.decodeFn(
				fixture.engine.query(
					fixture.binding.encodeFn({
						op: Skb2.Query[op],
						payload,
					}),
				),
			),
		controlFn: (op: keyof typeof Skb2.Control, payload: unknown = {}) =>
			fixture.binding.decodeFn(
				fixture.engine.control(
					fixture.binding.encodeFn({
						op: Skb2.Control[op],
						payload,
					}),
				),
			),
		viewFn,
		observeBoardFn: () => {
			fixture.engine.control(
				fixture.binding.encodeFn({
					op: Skb2.Control["view.set"],
					payload: {
						viewRevision: 1,
						boardObservationRevision: 1,
						detail: null,
					},
				}),
			);
			const receipt = z
				.object({
					readSequence: z.number(),
					viewRevision: z.number(),
					resetRevision: z.number(),
					view: EngineWorkerViewSchema,
				})
				.parse(
					fixture.binding.decodeFn(
						fixture.engine.query(
							fixture.binding.encodeFn({
								op: Skb2.Query["publication.read"],
								payload: {
									previousBoard: null,
								},
							}),
						),
					),
				);
			fixture.engine.control(
				fixture.binding.encodeFn({
					op: Skb2.Control["publication.consume"],
					payload: {
						throughSequence: receipt.readSequence,
						viewRevision: receipt.viewRevision,
						resetRevision: receipt.resetRevision,
						navigationSequence: null,
					},
				}),
			);
			return receipt.view.board;
		},
		/** Acquiring/releasing the lease are real commands; only the target query is read-only. */
		previewWithLeaseFn: (
			source: StateItemSchema.Type,
			target: DropItemCommand.SemanticTarget,
		) => {
			const interactionId = nextInteractionId++;
			assert.equal(
				resultFn(
					fixture.commandFn({
						op: "ui.interaction.start",
						payload: {
							interactionId,
							origin: {
								kind: "tool",
							},
							source: semanticReferenceFn(source),
						},
					}),
				),
				true,
			);
			const held = fixture.readCheckpointFn();
			fixture.engine.control(
				fixture.binding.encodeFn({
					op: Skb2.Control["interaction.target"],
					payload: {
						interactionId,
						targetRevision: 1,
						target,
					},
				}),
			);
			const interaction = viewFn().interaction;
			assert.ok(interaction);
			assert.ok(interaction.state === "active");
			assert.ok(interaction.preview);
			assert.deepEqual(fixture.readCheckpointFn(), held);
			resultFn(
				fixture.commandFn({
					op: "ui.interaction.cancel",
					payload: {
						interactionId,
					},
				}),
			);
			return interaction.preview;
		},
	};
});
