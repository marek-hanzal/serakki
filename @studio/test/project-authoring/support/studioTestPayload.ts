import { timeConditions } from "~test/condition/support/timeConditions";
import {
	createAlternateTestAvifBytes,
	createTestAvifBytes,
} from "~test/game-directory-support/fn/createTestAvifBytes";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import type { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const StudioTestUids = {
	water: 101,
	initial: 201,
	room10: 202,
	second: 203,
	room3: 204,
	third: 205,
	remote: 206,
	atmosphere: 301,
	hero: 401,
	waterArtwork: 402,
	waterMaterial: 501,
	daytime: 1001,
	daytimeRuleSet: 1002,
	nighttime: 1003,
	nighttimeRuleSet: 1004,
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
		{
			uid: StudioTestUids.room10,
			title: "room-10",
			width: 2,
			height: 2,
			atmosphereUid: StudioTestUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: StudioTestUids.second,
			title: "second",
			width: 2,
			height: 2,
			atmosphereUid: StudioTestUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: StudioTestUids.room3,
			title: "room-3",
			width: 2,
			height: 2,
			atmosphereUid: StudioTestUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: StudioTestUids.third,
			title: "third",
			width: 2,
			height: 2,
			atmosphereUid: StudioTestUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: StudioTestUids.remote,
			title: "remote",
			width: 2,
			height: 2,
			atmosphereUid: StudioTestUids.atmosphere,
			mask: [],
			board: [],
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
			...timeConditions({
				daytime: StudioTestUids.daytime,
				daytimeRuleSet: StudioTestUids.daytimeRuleSet,
				nighttime: StudioTestUids.nighttime,
				nighttimeRuleSet: StudioTestUids.nighttimeRuleSet,
			}),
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

export const studioTestPayload = {
	version: "1.0",
	serakki: SerakkiAppVersion,
	config: studioTestConfig,
	resources: [
		{
			uid: StudioTestUids.hero,
			type: "image",
			bytes: createTestAvifBytes(),
		},
		{
			uid: StudioTestUids.waterArtwork,
			type: "artwork",
			bytes: createAlternateTestAvifBytes(),
		},
	] satisfies ReadonlyArray<ResourceSchema.Type>,
};

/** Renderer/repository projection of the same fixture's prepared resource bodies. */
export const studioTestResources = studioTestPayload.resources.map(({ uid, type, bytes }) => ({
	uid,
	title: uid === StudioTestUids.hero ? "hero" : "item-water",
	type,
	size: bytes.byteLength,
	version: "1",
	pack: {
		size: bytes.byteLength,
		version: "1-pack",
	},
}));
