import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const StudioTestUids = {
	water: 101,
	initial: 201,
	atmosphere: 301,
	hero: 401,
	waterArtwork: 402,
	waterMaterial: 501,
} as const;

export const studioTestConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(StudioTestUids.waterMaterial, StudioTestUids.waterArtwork, "item-water"),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: StudioTestUids.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: StudioTestUids.hero,
	},
	meta: {
		id: "studio-test",
		title: "Studio test",
		defaultSpaceSize: {
			width: 2,
			height: 2,
		},
	},
	spaces: [
		{
			atmosphereUid: StudioTestUids.atmosphere,
			mask: [],
			uid: StudioTestUids.initial,
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					itemUid: StudioTestUids.water,
					x: 0,
					y: 0,
				},
			],
		},
	],
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: StudioTestUids.initial,
		initialSpaceUids: [
			StudioTestUids.initial,
		],
	},

	items: {
		[StudioTestUids.water]: {
			ui: "detail",
			trigger: "open",
			uid: StudioTestUids.water,
			title: "Water",
			description: "Water",
			artwork: {
				scale: 0.8,
				materialUid: StudioTestUids.waterMaterial,
			},
		},
	},
});
