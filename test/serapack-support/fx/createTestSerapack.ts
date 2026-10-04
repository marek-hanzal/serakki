import { Effect } from "effect";

import { encodeTestSerapackPayloadFx } from "~test/serapack-support/fx/testSerapackCodecFx";
import { encodeTestSerapackEnvelopeFx } from "~test/serapack-support/fx/testSerapackCodecFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import type { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { createTestAvifBytes } from "~test/serapack-support/fn/createTestAvifBytes";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

export const testSerapackConfig = GameConfigSchema.parse({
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

export const createTestSerapack = (
	config = testSerapackConfig,
	packageId = config.meta.id,
	version: GameVersionSchema.Type = "1.0",
	serakki: SerakkiVersionSchema.Type = SerakkiAppVersion,
) => {
	const identifiedConfig = {
		...config,
		meta: {
			...config.meta,
			id: packageId,
		},
	};
	const encoded = Effect.runSync(
		encodeTestSerapackPayloadFx({
			version,
			serakki,
			config: identifiedConfig,
			resources: [
				{
					uid: "hero",
					type: "image",
					metadata: {
						title: "Hero",
					},
					bytes: createTestAvifBytes(),
				},
				{
					uid: "asset-water",
					type: "artwork",
					metadata: {
						title: "Water",
					},
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	return Effect.runSync(
		encodeTestSerapackEnvelopeFx({
			payload: encoded,
		}),
	);
};
