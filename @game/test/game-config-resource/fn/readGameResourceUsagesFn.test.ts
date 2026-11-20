// long-file: 466 lines; readGameResourceUsagesFn reference facts: each scenario pins one usage family at its exact paths; the bulk is literal config fixtures.
import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import {
	SyntheticConfigUids,
	syntheticGameConfig,
} from "~test/game-config/support/syntheticConfig";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

it("tracks only rendered letter images and live translations for resource deletion", () => {
	const introduction = [
		"![Mascot](artwork:%36%31%30%31)",
		"![Map][map] ![Map again][map]",
		"[map]: image:6102",
		"[unused]: artwork:6103",
		"`![Example](artwork:6104)`",
		"```md\n![Example](image:6105)\n```",
		"[Ordinary link](artwork:6106)",
		"Read the note[^used].",
		"[^unused]: ![Unused footnote](image:6107)",
		"[^used]: ![Used footnote](image:6108)",
	].join("\n\n");
	const usages = readGameResourceUsagesFn(
		prepareGameConfigFn({
			...syntheticGameConfig,
			meta: {
				...syntheticGameConfig.meta,
				introduction,
			},
			translations: {
				cs: [
					{
						target: {
							type: "game",
							field: "introduction",
						},
						value: introduction,
						translation: "![Česká mapa](image:6109)",
					},
					{
						target: {
							type: "game",
							field: "introduction",
						},
						value: "Old letter",
						translation: "![Old](image:6110)",
					},
				],
			},
		}),
	).filter((usage) => usage.owner === "project" && usage.optional);
	expect(
		usages.map(({ resourceType, resourceUid }) => [
			resourceType,
			resourceUid,
		]),
	).toEqual([
		[
			"artwork",
			6101,
		],
		[
			"image",
			6102,
		],
		[
			"image",
			6108,
		],
		[
			"image",
			6109,
		],
	]);
	expect(usages.at(-1)?.path).toEqual([
		"translations",
		"cs",
		0,
		"translation",
		"image",
		6109,
	]);
});

it("tracks Item description images and only current translated descriptions under their exact Item owner", () => {
	const description = "![Map](image:6111) ![Art](artwork:6112)";
	const usages = readGameResourceUsagesFn(
		prepareGameConfigFn({
			...syntheticGameConfig,
			items: {
				[SyntheticConfigUids.water]: {
					...syntheticGameConfig.items[SyntheticConfigUids.water],
					description,
				},
			},
			translations: {
				cs: [
					{
						target: {
							type: "item",
							itemUid: SyntheticConfigUids.water,
							field: "description",
						},
						value: description,
						translation: "![Mapa](image:6113)",
					},
					{
						target: {
							type: "item",
							itemUid: SyntheticConfigUids.water,
							field: "description",
						},
						value: "Old description",
						translation: "![Old](image:6110)",
					},
					{
						target: {
							type: "item",
							itemUid: 999999,
							field: "description",
						},
						value: description,
						translation: "![Removed](image:6114)",
					},
					{
						target: {
							type: "item",
							itemUid: SyntheticConfigUids.water,
							field: "title",
						},
						value: syntheticGameConfig.items[SyntheticConfigUids.water].title,
						translation: "![Plain title](image:6115)",
					},
				],
			},
		}),
	).filter((usage) => usage.optional);
	expect(usages.map(({ resourceUid }) => resourceUid)).toEqual([
		6111,
		6112,
		6113,
	]);
	for (const usage of usages)
		expect(usage).toMatchObject({
			owner: "item",
			ownerId: SyntheticConfigUids.water,
			ownerUid: SyntheticConfigUids.water,
			ownerLabel: "Water",
		});
	expect(usages[0]?.path).toEqual([
		"items",
		String(SyntheticConfigUids.water),
		"description",
		"image",
		6111,
	]);
	expect(usages[2]?.path).toEqual([
		"translations",
		"cs",
		0,
		"translation",
		"image",
		6113,
	]);
});

it("retains every authored resource identity and field path without inventing optional references", () => {
	const config = GameConfigSchema.parse({
		...syntheticGameConfig,
		materials: [
			{
				...createTestMaterial(8001, 9001),
				normal: {
					artworkUid: 9003,
					strength: 1,
					influence: 0.6,
				},
				roughness: {
					artworkUid: 9004,
					factor: 0.65,
				},
				metallic: {
					artworkUid: 9005,
					factor: 1,
				},
				specular: {
					artworkUid: 9006,
					factor: 1,
				},
				emissive: {
					artworkUid: 9007,
					color: "#FFFFFF",
					intensity: 2,
					bloom: {
						intensity: 0.5,
						radius: 0.2,
					},
				},
				translucency: {
					artworkUid: 9008,
					thicknessArtworkUid: 9009,
					strength: 1,
					density: 1,
					radius: 0,
				},
				glow: {
					scale: 1,
					artworkUid: 9010,
					color: "#FFFFFF",
					intensity: 1,
					offset: {
						x: 0,
						y: 0,
					},
					bloom: {
						intensity: 0.5,
						radius: 0.2,
					},
				},
			},
			createTestMaterial(8002, 9002),
		],
		cursors: {
			action: {
				artwork: 17001,
				hotspotX: 50,
				hotspotY: 50,
			},
			default: {
				artwork: 17002,
				hotspotX: 8,
				hotspotY: 4,
			},
		},
		resources: {
			hero: SyntheticConfigUids.hero,
			icon: 16001,
		},
		music: {
			defaultPlaylistUid: 12001,

			playlists: {
				12001: {
					title: "Start",
					tracks: [
						13001,
					],
				},

				12002: {
					title: "Night",
					tracks: [
						13001,
						13002,
					],
				},
			},
		},
		sfx: {
			events: {
				"job:started": 14001,
				"item-detail:opened": 14002,
			},
		},
		items: {
			[SyntheticConfigUids.water]: {
				...syntheticGameConfig.items[SyntheticConfigUids.water],
				artwork: {
					...syntheticGameConfig.items[SyntheticConfigUids.water].artwork,
					materialUid: 8001,
				},

				production: {
					lines: [
						{
							uid: 15001,
							title: "Gather",
							input: [],
							artwork: 18001,
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
			},
		},
	});
	const usages = readGameResourceUsagesFn(prepareGameConfigFn(config));
	const references = usages.map(({ resourceUid, resourceType, owner, path }) => [
		resourceUid,
		resourceType,
		owner,
		path,
	]);
	// These are the exact reference facts used for deletion safety and diagnostics.
	expect(references).toEqual(
		expect.arrayContaining([
			[
				17001,
				"artwork",
				"project",
				[
					"cursors",
					"action",
					"artwork",
				],
			],
			[
				17002,
				"artwork",
				"project",
				[
					"cursors",
					"default",
					"artwork",
				],
			],
			[
				SyntheticConfigUids.hero,
				"image",
				"project",
				[
					"resources",
					"hero",
				],
			],
			[
				16001,
				"artwork",
				"project",
				[
					"resources",
					"icon",
				],
			],
			[
				13001,
				"music",
				"project",
				[
					"music",
					"playlists",
					"12001",
					"tracks",
					0,
				],
			],
			[
				13002,
				"music",
				"project",
				[
					"music",
					"playlists",
					"12002",
					"tracks",
					1,
				],
			],
			[
				14001,
				"sfx",
				"project",
				[
					"sfx",
					"events",
					"job:started",
				],
			],
			[
				14002,
				"sfx",
				"project",
				[
					"sfx",
					"events",
					"item-detail:opened",
				],
			],
			[
				9001,
				"artwork",
				"project",
				[
					"materials",
					0,
					"artworkUid",
				],
			],
			[
				9002,
				"artwork",
				"project",
				[
					"materials",
					1,
					"artworkUid",
				],
			],
			[
				18001,
				"artwork",
				"item",
				[
					"items",
					String(SyntheticConfigUids.water),
					"production",
					"lines",
					0,
					"artwork",
				],
			],
		]),
	);
	expect(references).toHaveLength(20);
	for (const [channel, resourceUid] of Object.entries({
		normal: 9003,
		roughness: 9004,
		metallic: 9005,
		specular: 9006,
		translucency: 9008,
		emissive: 9007,
		glow: 9010,
	})) {
		expect(references).toContainEqual([
			resourceUid,
			"artwork",
			"project",
			[
				"materials",
				0,
				channel,
				"artworkUid",
			],
		]);
	}
	expect(references).toContainEqual([
		9009,
		"artwork",
		"project",
		[
			"materials",
			0,
			"translucency",
			"thicknessArtworkUid",
		],
	]);
	expect(usages.some(({ resourceUid }) => resourceUid === 8001 || resourceUid === 8002)).toBe(
		false,
	);
	expect(usages.filter(({ owner }) => owner === "item")).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				ownerId: SyntheticConfigUids.water,
				ownerUid: SyntheticConfigUids.water,
			}),
		]),
	);
});
