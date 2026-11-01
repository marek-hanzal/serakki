import { constantConditions } from "~test/condition/support/constantConditions";
import {
	createAlternateTestAvifBytes,
	createTestAvifBytes,
} from "~/../test/game-directory-support/fn/createTestAvifBytes";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const studioTestConfig = GameConfigSchema.parse({
	materials: [
		createTestMaterial("item-water", "item-water"),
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
		id: "studio-test",
		title: "Studio test",
		board: {
			width: 2,
			height: 2,
		},
	},
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "initial",
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					itemUid: "water",
					x: 0,
					y: 0,
				},
			],
		},
		{
			uid: "room-10",
			title: "room-10",
			width: 2,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "second",
			title: "second",
			width: 2,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "room-3",
			title: "room-3",
			width: 2,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "third",
			title: "third",
			width: 2,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 2,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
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
				materialUid: "item-water",
			},
			lines: [],
		},
	},
});

export const studioTestPayload = {
	version: "1.0",
	serakki: SerakkiAppVersion,
	config: studioTestConfig,
	resources: [
		{
			uid: "hero",
			type: "image",
			bytes: createTestAvifBytes(),
		},
		{
			uid: "item-water",
			type: "artwork",
			bytes: createAlternateTestAvifBytes(),
		},
	] satisfies ReadonlyArray<ResourceSchema.Type>,
};

/** Renderer/repository projection of the same fixture's disk-backed AVIF files. */
export const studioTestResources = studioTestPayload.resources.map(({ uid, type, bytes }) => ({
	uid,
	title: uid,
	type,
	size: bytes.byteLength,
	version: "1",
	pack: {
		size: bytes.byteLength,
		version: "1-pack",
	},
}));
