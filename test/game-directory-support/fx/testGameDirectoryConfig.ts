import { constantConditions } from "~test/condition/support/constantConditions";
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
	spaces: [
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
		{
			uid: "room-7",
			title: "room-7",
			width: 2,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-8",
			title: "room-8",
			width: 2,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "initial",
		initialSpaceUids: [
			"initial",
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
				materialUid: "asset-water",
			},
			lines: [],
		},
	},
});
