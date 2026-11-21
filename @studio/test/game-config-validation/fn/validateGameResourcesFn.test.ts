// long-file: 331 lines; four resource-admission scenarios on one owner sharing one synthetic config.
import { describe, expect, it } from "vitest";

import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateGameResourcesFn } from "~studio/game-config-validation/fn/validateGameResourcesFn";
import {
	createRootSource,
	createSimpleItem,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

const SyntheticConfigUids = {
	water: 101,
	hero: ValidationTestUids.hero,
	waterArtwork: ValidationTestUids.sharedArtwork,
	waterMaterial: ValidationTestUids.sharedMaterial,
} as const;

const syntheticGameConfig = createRootSource({
	items: {
		[SyntheticConfigUids.water]: createSimpleItem({
			uid: SyntheticConfigUids.water,
			title: "Water",
		}),
	},
}).value;

const Uids = {
	startPlaylist: 8001,
	nightPlaylist: 8002,
	theme: 4001,
	namedWrong: 4002,
	namedMissing: 4003,
	click: 4004,
	missingDecoration: 4005,
	wrongDecoration: 4006,
	portrait: 4007,
	itemMap: 4008,
	missingItemDecoration: 4009,
	mask: 4010,
} as const;

const config = prepareGameConfigFn({
	...syntheticGameConfig,
	music: {
		defaultPlaylistUid: Uids.startPlaylist,

		playlists: {
			[Uids.startPlaylist]: {
				title: "Start",
				tracks: [
					Uids.theme,
				],
			},

			[Uids.nightPlaylist]: {
				title: "Night",
				tracks: [
					Uids.namedWrong,
					Uids.namedMissing,
				],
			},
		},
	},
	sfx: {
		events: {
			"job:started": Uids.click,
		},
	},
});
const provenance = prepareGameSourceProvenanceFn({
	resources: "project.json",
	materials: "materials.json",
	music: "playlist.json",
	sfx: "effects.json",
	items: {
		[SyntheticConfigUids.water]: "items/water.json",
	},
});

describe("resource reference admission", () => {
	it("allows unresolved Markdown decorations without reporting valid text-only resources as unused", () => {
		const base = validateGameResourcesFn({
			config: prepareGameConfigFn(syntheticGameConfig),
			provenance,
			resources: [],
		});
		const diagnostics = validateGameResourcesFn({
			config: prepareGameConfigFn({
				...syntheticGameConfig,
				counters: [],
				meta: {
					...syntheticGameConfig.meta,
					introduction: `![Missing](artwork:${Uids.missingDecoration}) ![Wrong type](image:${Uids.wrongDecoration}) ![Portrait](artwork:${Uids.portrait})`,
				},
				items: {
					[SyntheticConfigUids.water]: {
						...syntheticGameConfig.items[SyntheticConfigUids.water],
						description: `![Map](image:${Uids.itemMap}) ![Missing](artwork:${Uids.missingItemDecoration}) ![Wrong type](image:${Uids.wrongDecoration})`,
					},
				},
				groups: [],
			}),
			provenance,
			resources: [
				{
					uid: Uids.itemMap,
					type: "image",
					path: "image/item-map.avif",
				},
				{
					uid: Uids.wrongDecoration,
					type: "music",
					path: "music/wrong.ogg",
				},
				{
					uid: Uids.portrait,
					type: "artwork",
					path: "artwork/portrait.avif",
				},
			],
		});
		expect(diagnostics).toEqual(base);
	});

	it("allows an absent baked mask but rejects Artwork at the Material mask UID", () => {
		const config = prepareGameConfigFn({
			...syntheticGameConfig,
			materials: [
				{
					...createTestMaterial(
						SyntheticConfigUids.waterMaterial,
						SyntheticConfigUids.waterArtwork,
					),
					baked: {
						resources: {
							mask: Uids.mask,
						},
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
				uid: SyntheticConfigUids.hero,
				type: "image",
				path: "image/hero.avif",
			},
			{
				uid: SyntheticConfigUids.waterArtwork,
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
						uid: Uids.mask,
						type: "artwork",
						path: "artwork/item-water.material.mask.avif",
					},
				],
			}),
		).toEqual([
			expect.objectContaining({
				code: "resource:type-mismatch",
				resourceUid: Uids.mask,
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
					uid: SyntheticConfigUids.waterArtwork,
					type: "image",
					path: "image/water.avif",
				},
				{
					uid: Uids.click,
					type: "music",
					path: "music/click.ogg",
				},
				{
					uid: Uids.namedWrong,
					type: "image",
					path: "image/named-wrong.avif",
				},
			],
		});
		expect(diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: "resource:missing",
					resourceUid: SyntheticConfigUids.hero,
					source: "project.json",
					path: [
						"resources",
						"hero",
					],
				}),
				expect.objectContaining({
					code: "resource:type-mismatch",
					resourceUid: Uids.namedWrong,
					expectedType: "music",
					actualType: "image",
					source: "playlist.json",
					path: [
						"music",
						"playlists",
						String(Uids.nightPlaylist),
						"tracks",
						0,
					],
				}),
				expect.objectContaining({
					code: "resource:missing",
					resourceUid: Uids.namedMissing,
					source: "playlist.json",
					path: [
						"music",
						"playlists",
						String(Uids.nightPlaylist),
						"tracks",
						1,
					],
				}),
				expect.objectContaining({
					code: "resource:type-mismatch",
					resourceUid: SyntheticConfigUids.waterArtwork,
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
					resourceUid: Uids.theme,
					source: "playlist.json",
					path: [
						"music",
						"playlists",
						String(Uids.startPlaylist),
						"tracks",
						0,
					],
				}),
				expect.objectContaining({
					code: "resource:type-mismatch",
					resourceUid: Uids.click,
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
					uid: SyntheticConfigUids.hero,
					path: "a/hero.avif",
					type: "image",
				},
				{
					uid: SyntheticConfigUids.hero,
					path: "b/hero.avif",
					type: "image",
				},
			],
		});
		expect(diagnostics[0]).toMatchObject({
			code: "resource:duplicate",
			resourceUid: SyntheticConfigUids.hero,
			sources: [
				"a/hero.avif",
				"b/hero.avif",
			],
		});
		expect(diagnostics).toContainEqual(
			expect.objectContaining({
				code: "resource:missing",
				resourceUid: SyntheticConfigUids.waterArtwork,
			}),
		);
	});
});
