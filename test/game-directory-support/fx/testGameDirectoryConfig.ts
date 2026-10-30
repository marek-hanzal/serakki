import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const testGameDirectoryConfig = GameConfigSchema.parse({
	materials: [
		createTestMaterial("asset-water", "asset-water"),
	],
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
		id: "game:test",
		title: "Test game",
		board: {
			width: 2,
			height: 2,
		},
	},
	templates: [
		{
			atmosphereUid: "atmosphere:default",
			uid: "initial",
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					itemUid: "water",
					x: 1,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpace: 0,
		spaces: [
			{
				space: 0,
				templateUid: "initial",
			},
		],
	},
	items: {
		water: {
			maxQueueSize: 1,
			lines: [],

			uid: "water",
			progress: "default",

			title: "Water",
			description: "Water",
			artwork: {
				scale: 0.8,
				default: [
					"asset-water",
				],
			},
		},
	},
});
