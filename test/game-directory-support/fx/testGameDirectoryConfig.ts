import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const testGameDirectoryConfig = GameConfigSchema.parse({
	resources: {
		hero: "hero",
	},
	meta: {
		runtime: "mini",
		id: "game:test",
		title: "Test game",
		board: {
			width: 2,
			height: 2,
		},
	},
	templates: [
		{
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
