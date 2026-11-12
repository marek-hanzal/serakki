import { describe, expect, it } from "vitest";

import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

const config = prepareGameConfigFn({
	...studioTestConfig,
	music: {
		defaultPlaylistUid: "start",

		playlists: {
			start: {
				title: "Start",
				tracks: [
					"theme",
				],
			},

			night: {
				title: "Night",
				tracks: [
					"named-wrong",
					"named-missing",
				],
			},
		},
	},
	sfx: {
		events: {
			"job:started": "click",
		},
	},
});
const provenance = prepareGameSourceProvenanceFn({
	resources: "project.json",
	materials: "materials.json",
	music: "playlist.json",
	sfx: "effects.json",
	items: {
		water: "items/water.json",
	},
});

describe("resource reference admission", () => {
	it("allows unresolved Markdown decorations without reporting valid text-only resources as unused", () => {
		const base = validateGameResourcesFn({
			config: prepareGameConfigFn(studioTestConfig),
			provenance,
			resources: [],
		});
		const diagnostics = validateGameResourcesFn({
			config: prepareGameConfigFn({
				...studioTestConfig,
				counters: [],
				meta: {
					...studioTestConfig.meta,
					introduction:
						"![Missing](artwork:missing) ![Wrong type](image:wrong) ![Portrait](artwork:portrait)",
				},
				items: {
					water: {
						...studioTestConfig.items.water,
						description:
							"![Map](image:item-map) ![Missing](artwork:item-missing) ![Wrong type](image:wrong)",
					},
				},
				groups: [],
			}),
			provenance,
			resources: [
				{
					uid: "item-map",
					type: "image",
					path: "image/item-map.avif",
				},
				{
					uid: "wrong",
					type: "music",
					path: "music/wrong.ogg",
				},
				{
					uid: "portrait",
					type: "artwork",
					path: "artwork/portrait.avif",
				},
			],
		});
		expect(diagnostics).toEqual(base);
	});

	it("allows an absent baked mask but rejects Artwork at the Material mask UID", () => {
		const config = prepareGameConfigFn({
			...studioTestConfig,
			materials: [
				{
					...createTestMaterial("item-water", "item-water"),
					baked: {
						alphaBounds: {
							left: 0,
							top: 0,
							right: 1,
							bottom: 1,
						},
						mask: {
							width: 1,
							height: 1,
							padding: 0,
						},
					},
				},
			],
		});
		const resources = [
			{
				uid: "hero",
				type: "image",
				path: "image/hero.avif",
			},
			{
				uid: "item-water",
				type: "artwork",
				path: "artwork/item-water.avif",
			},
		] as const;
		expect(
			validateGameResourcesFn({
				config,
				provenance,
				resources,
			}),
		).toEqual([]);
		expect(
			validateGameResourcesFn({
				config,
				provenance,
				resources: [
					...resources,
					{
						uid: "item-water.material.mask",
						type: "artwork",
						path: "artwork/item-water.material.mask.avif",
					},
				],
			}),
		).toEqual([
			expect.objectContaining({
				code: "resource:type-mismatch",
				resourceUid: "item-water.material.mask",
				expectedType: "material",
				actualType: "artwork",
				source: "materials.json",
			}),
		]);
	});

	it("rejects missing and wrong semantic types with the exact source for every provenance owner", () => {
		const diagnostics = validateGameResourcesFn({
			config,
			provenance,
			resources: [
				{
					uid: "item-water",
					type: "image",
					path: "image/water.avif",
				},
				{
					uid: "click",
					type: "music",
					path: "music/click.ogg",
				},
				{
					uid: "named-wrong",
					type: "image",
					path: "image/named-wrong.avif",
				},
			],
		});
		expect(diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: "resource:missing",
					resourceUid: "hero",
					source: "project.json",
					path: [
						"resources",
						"hero",
					],
				}),
				expect.objectContaining({
					code: "resource:type-mismatch",
					resourceUid: "named-wrong",
					expectedType: "music",
					actualType: "image",
					source: "playlist.json",
					path: [
						"music",
						"playlists",
						"night",
						"tracks",
						0,
					],
				}),
				expect.objectContaining({
					code: "resource:missing",
					resourceUid: "named-missing",
					source: "playlist.json",
					path: [
						"music",
						"playlists",
						"night",
						"tracks",
						1,
					],
				}),
				expect.objectContaining({
					code: "resource:type-mismatch",
					resourceUid: "item-water",
					expectedType: "artwork",
					actualType: "image",
					source: "materials.json",
					path: [
						"materials",
						0,
						"artworkUid",
					],
				}),
				expect.objectContaining({
					code: "resource:missing",
					resourceUid: "theme",
					source: "playlist.json",
					path: [
						"music",
						"playlists",
						"start",
						"tracks",
						0,
					],
				}),
				expect.objectContaining({
					code: "resource:type-mismatch",
					resourceUid: "click",
					expectedType: "sfx",
					actualType: "music",
					source: "effects.json",
					path: [
						"sfx",
						"events",
						"job:started",
					],
				}),
			]),
		);
		expect(diagnostics).toHaveLength(6);
	});

	it("reports duplicate exact resource providers before reference diagnostics", () => {
		const diagnostics = validateGameResourcesFn({
			config,
			provenance,
			resources: [
				{
					uid: "hero",
					path: "a/hero.avif",
					type: "image",
				},
				{
					uid: "hero",
					path: "b/hero.avif",
					type: "image",
				},
			],
		});
		expect(diagnostics[0]).toMatchObject({
			code: "resource:duplicate",
			resourceUid: "hero",
			sources: [
				"a/hero.avif",
				"b/hero.avif",
			],
		});
		expect(diagnostics).toContainEqual(
			expect.objectContaining({
				code: "resource:missing",
				resourceUid: "item-water",
			}),
		);
	});
});
