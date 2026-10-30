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
					x: 0,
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
					"item-water",
				],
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
