import { timeConditions } from "~test/condition/support/timeConditions";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, type Layer } from "effect";

import { useGameFx } from "~test/support/useGameFx";
import type { GameLayerFx } from "~test/support/GameLayerFx";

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

export const run = <A, E>(
	effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof GameLayerFx>>>,
	gameConfig: GameConfigSchema.Type = config,
) =>
	Effect.runSync(
		effect.pipe(
			useGameFx({
				config: gameConfig,
			}),
		),
	);
