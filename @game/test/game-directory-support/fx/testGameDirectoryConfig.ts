import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const GameDirectoryTestUids = {
	water: 11,
	initial: 21,
	room7: 22,
	room8: 23,
	atmosphere: 31,
	hero: 41,
	waterArtwork: 51,
	waterMaterial: 61,
} as const;
const U = GameDirectoryTestUids;

export const testGameDirectoryConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.waterMaterial, U.waterArtwork, "asset-water"),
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
		id: "game:test",
		title: "Test game",
		defaultSpaceSize: {
			width: 2,
			height: 2,
		},
	},
	spaces: [
		{
			atmosphereUid: U.atmosphere,
			uid: U.initial,
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					itemUid: U.water,
					x: 1,
					y: 0,
				},
			],
		},
		{
			uid: U.room7,
			title: "room-7",
			width: 2,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		},
		{
			uid: U.room8,
			title: "room-8",
			width: 2,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.initial,
		initialSpaceUids: [
			U.initial,
		],
	},
	items: {
		[U.water]: {
			ui: "detail",
			trigger: "open",
			...timeConditions({
				daytime: 1001,
				daytimeRuleSet: 1002,
				nighttime: 1003,
				nighttimeRuleSet: 1004,
			}),
			uid: U.water,
			title: "Water",
			description: "Water",
			artwork: {
				scale: 0.8,
				materialUid: U.waterMaterial,
			},
		},
	},
});

/** The media `testGameDirectoryConfig` references: its Hero Image and the water Material Artwork. */
export const testGameDirectoryResources = [
	{
		uid: U.hero,
		type: "image",
	},
	{
		uid: U.waterArtwork,
		type: "artwork",
	},
] as const;
