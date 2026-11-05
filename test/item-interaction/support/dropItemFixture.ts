import { constantConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, type Layer } from "effect";

import { useGameFx } from "~test/support/useGameFx";
import type { GameLayerFx } from "~test/support/GameLayerFx";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const configInput = {
	materials: [
		"artwork:water",
		"artwork:stone",
	].map((uid) => createTestMaterial(uid, uid)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:drop-item",
		title: "Drop item",
		board: {
			width: 3,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		water: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "water",
			progress: "default",
			title: "Water",
			description: "Water",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:water",
			},
			lines: [],
		},
		stone: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "stone",
			progress: "default",
			title: "Stone",
			description: "Stone",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:stone",
			},
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 3,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 3,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
} as const;

export const config = GameConfigSchema.parse(configInput);

export const interactionConfig = GameConfigSchema.parse({
	...configInput,
	meta: {
		...configInput.meta,
		id: "game:drop-item-apply-receive",
	},
	items: {
		...configInput.items,
		water: {
			...constantConditions,
			...configInput.items.water,
			interactions: [
				{
					uid: "interaction:4950228fe57ef3e319710f09",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "stone",
					},
					dragged: [
						{
							lineUid: "interaction-line:4950228fe57ef3e319710f09:dragged",
							weight: 1,
						},
					],
				},
			],
			lines: [
				{
					uid: "interaction-line:4950228fe57ef3e319710f09:dragged",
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
		},
	},
});

export const sourceLocation = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
};

export const emptyLocation = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 2,
		y: 1,
	},
};

export const occupiedLocation = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 1,
		y: 0,
	},
};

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
