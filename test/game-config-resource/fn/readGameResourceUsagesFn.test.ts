import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

it("tracks only rendered letter images and live translations for resource deletion", () => {
	const introduction = [
		"![Mascot](artwork:letter%20mascot)",
		"![Map][map] ![Map again][map]",
		"[map]: image:letter-map",
		"[unused]: artwork:unused",
		"`![Example](artwork:inline-code)`",
		"```md\n![Example](image:fenced-code)\n```",
		"[Ordinary link](artwork:link)",
		"Read the note[^used].",
		"[^unused]: ![Unused footnote](image:unused-footnote)",
		"[^used]: ![Used footnote](image:used-footnote)",
	].join("\n\n");
	const usages = readGameResourceUsagesFn(
		prepareGameConfigFn({
			...studioTestConfig,
			meta: {
				...studioTestConfig.meta,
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
						translation: "![Česká mapa](image:czech-map)",
					},
					{
						target: {
							type: "game",
							field: "introduction",
						},
						value: "Old letter",
						translation: "![Old](image:stale-map)",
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
			"letter mascot",
		],
		[
			"image",
			"letter-map",
		],
		[
			"image",
			"used-footnote",
		],
		[
			"image",
			"czech-map",
		],
	]);
	expect(usages.at(-1)?.path).toEqual([
		"translations",
		"cs",
		0,
		"translation",
		"image",
		"czech-map",
	]);
});

it("tracks Item description images and only current translated descriptions under their exact Item owner", () => {
	const description = "![Map](image:description-map) ![Art](artwork:description-art)";
	const usages = readGameResourceUsagesFn(
		prepareGameConfigFn({
			...studioTestConfig,
			items: {
				water: {
					...constantConditions,
					...studioTestConfig.items.water,
					description,
				},
			},
			translations: {
				cs: [
					{
						target: {
							type: "item",
							itemUid: "water",
							field: "description",
						},
						value: description,
						translation: "![Mapa](image:translated-map)",
					},
					{
						target: {
							type: "item",
							itemUid: "water",
							field: "description",
						},
						value: "Old description",
						translation: "![Old](image:stale-map)",
					},
					{
						target: {
							type: "item",
							itemUid: "removed",
							field: "description",
						},
						value: description,
						translation: "![Removed](image:orphan-map)",
					},
					{
						target: {
							type: "item",
							itemUid: "water",
							field: "title",
						},
						value: studioTestConfig.items.water.title,
						translation: "![Plain title](image:title-map)",
					},
				],
			},
		}),
	).filter((usage) => usage.optional);
	expect(usages.map(({ resourceUid }) => resourceUid)).toEqual([
		"description-map",
		"description-art",
		"translated-map",
	]);
	for (const usage of usages)
		expect(usage).toMatchObject({
			owner: "item",
			ownerId: "water",
			ownerUid: "water",
			ownerLabel: "Water",
		});
	expect(usages[0]?.path).toEqual([
		"items",
		"water",
		"description",
		"image",
		"description-map",
	]);
	expect(usages[2]?.path).toEqual([
		"translations",
		"cs",
		0,
		"translation",
		"image",
		"translated-map",
	]);
});

it("retains every authored resource identity and field path without inventing optional references", () => {
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		materials: [
			{
				...createTestMaterial("surface:base", "base"),
				normal: {
					artworkUid: "normal",
					strength: 1,
					influence: 0.6,
				},
				roughness: {
					artworkUid: "roughness",
					factor: 0.65,
				},
				metallic: {
					artworkUid: "metallic",
					factor: 1,
				},
				specular: {
					artworkUid: "specular",
					factor: 1,
				},
				emissive: {
					artworkUid: "emissive",
					color: "#FFFFFF",
					intensity: 2,
					bloom: {
						intensity: 0.5,
						radius: 0.2,
					},
				},
			},
			createTestMaterial("surface:overlay", "overlay"),
		],
		cursors: {
			action: {
				artwork: "drag-artwork",
				hotspotX: 50,
				hotspotY: 50,
			},
			default: {
				artwork: "cursor",
				hotspotX: 8,
				hotspotY: 4,
			},
		},
		resources: {
			hero: "hero",
			icon: "icon",
			"avatar-02": "avatar",
		},
		music: {
			playlist: [
				"theme",
			],
			playlists: {
				night: {
					title: "Night",
					tracks: [
						"theme",
						"night-track",
					],
				},
			},
		},
		sfx: {
			events: {
				"job:started": "job-start",
				"item-detail:opened": "detail-open",
			},
		},
		items: {
			water: {
				...constantConditions,
				...studioTestConfig.items.water,
				music: "detail-track",
				artwork: {
					...studioTestConfig.items.water.artwork,
					materialUid: "surface:base",
				},
				lines: [
					{
						...constantLineConditions,
						uid: "gather",
						title: "Gather",
						input: [],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "gather",
							lineUid: "gather",
							artwork: "line-art",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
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
				"drag-artwork",
				"artwork",
				"project",
				[
					"cursors",
					"action",
					"artwork",
				],
			],
			[
				"cursor",
				"artwork",
				"project",
				[
					"cursors",
					"default",
					"artwork",
				],
			],
			[
				"hero",
				"image",
				"project",
				[
					"resources",
					"hero",
				],
			],
			[
				"icon",
				"artwork",
				"project",
				[
					"resources",
					"icon",
				],
			],
			[
				"avatar",
				"image",
				"project",
				[
					"resources",
					"avatar-02",
				],
			],
			[
				"theme",
				"music",
				"project",
				[
					"music",
					"playlist",
					0,
				],
			],
			[
				"night-track",
				"music",
				"project",
				[
					"music",
					"playlists",
					"night",
					"tracks",
					1,
				],
			],
			[
				"job-start",
				"sfx",
				"project",
				[
					"sfx",
					"events",
					"job:started",
				],
			],
			[
				"detail-open",
				"sfx",
				"project",
				[
					"sfx",
					"events",
					"item-detail:opened",
				],
			],
			[
				"detail-track",
				"music",
				"item",
				[
					"items",
					"water",
					"music",
				],
			],
			[
				"base",
				"artwork",
				"project",
				[
					"materials",
					0,
					"artworkUid",
				],
			],
			[
				"overlay",
				"artwork",
				"project",
				[
					"materials",
					1,
					"artworkUid",
				],
			],
			[
				"line-art",
				"artwork",
				"item",
				[
					"items",
					"water",
					"production",
					"lines",
					0,
					"artwork",
				],
			],
		]),
	);
	expect(references).toHaveLength(19);
	for (const channel of [
		"normal",
		"roughness",
		"metallic",
		"specular",
		"emissive",
	]) {
		expect(references).toContainEqual([
			channel,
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
	expect(usages.some(({ resourceUid }) => resourceUid.startsWith("surface:"))).toBe(false);
	expect(usages.filter(({ owner }) => owner === "item")).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				ownerId: "water",
				ownerUid: "water",
			}),
		]),
	);
});
