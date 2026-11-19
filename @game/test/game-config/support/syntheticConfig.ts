import { timeConditions } from "~test/condition/support/timeConditions";
import {
	createAlternateTestAvifBytes,
	createTestAvifBytes,
} from "~test/game-directory-support/fn/createTestAvifBytes";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const SyntheticConfigUids = {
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

export const syntheticGameConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(SyntheticConfigUids.waterMaterial, SyntheticConfigUids.waterArtwork, "item-water"),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: SyntheticConfigUids.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: SyntheticConfigUids.hero,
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
			atmosphereUid: SyntheticConfigUids.atmosphere,
			mask: [],
			uid: SyntheticConfigUids.initial,
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					itemUid: SyntheticConfigUids.water,
					x: 0,
					y: 0,
				},
			],
		},
		{
			uid: SyntheticConfigUids.room10,
			title: "room-10",
			width: 2,
			height: 2,
			atmosphereUid: SyntheticConfigUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: SyntheticConfigUids.second,
			title: "second",
			width: 2,
			height: 2,
			atmosphereUid: SyntheticConfigUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: SyntheticConfigUids.room3,
			title: "room-3",
			width: 2,
			height: 2,
			atmosphereUid: SyntheticConfigUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: SyntheticConfigUids.third,
			title: "third",
			width: 2,
			height: 2,
			atmosphereUid: SyntheticConfigUids.atmosphere,
			mask: [],
			board: [],
		},
		{
			uid: SyntheticConfigUids.remote,
			title: "remote",
			width: 2,
			height: 2,
			atmosphereUid: SyntheticConfigUids.atmosphere,
			mask: [],
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: SyntheticConfigUids.initial,
		initialSpaceUids: [
			SyntheticConfigUids.initial,
		],
	},

	items: {
		[SyntheticConfigUids.water]: {
			ui: "detail",
			trigger: "open",
			...timeConditions({
				daytime: SyntheticConfigUids.daytime,
				daytimeRuleSet: SyntheticConfigUids.daytimeRuleSet,
				nighttime: SyntheticConfigUids.nighttime,
				nighttimeRuleSet: SyntheticConfigUids.nighttimeRuleSet,
			}),
			uid: SyntheticConfigUids.water,
			title: "Water",
			description: "Water",
			artwork: {
				scale: 0.8,
				materialUid: SyntheticConfigUids.waterMaterial,
			},
		},
	},
});

export const syntheticGamePayload = {
	version: "1.0",
	serakki: SerakkiAppVersion,
	config: syntheticGameConfig,
	resources: [
		{
			uid: SyntheticConfigUids.hero,
			type: "image",
			bytes: createTestAvifBytes(),
		},
		{
			uid: SyntheticConfigUids.waterArtwork,
			type: "artwork",
			bytes: createAlternateTestAvifBytes(),
		},
	] as const,
};

/** Renderer/repository projection of the same fixture's prepared resource bodies. */
export const syntheticGameResources = syntheticGamePayload.resources.map(({ uid, type, bytes }) => ({
	uid,
	title: uid === SyntheticConfigUids.hero ? "hero" : "item-water",
	type,
	size: bytes.byteLength,
	version: "1",
	pack: {
		size: bytes.byteLength,
		version: "1-pack",
	},
}));
