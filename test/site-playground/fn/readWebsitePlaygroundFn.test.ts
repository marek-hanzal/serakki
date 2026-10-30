import { expect, it } from "vitest";
import { readWebsitePlaygroundFn } from "~/site-playground/fn/readWebsitePlaygroundFn";
import { WebsiteImagesSchema } from "~/site-playground/schema/WebsiteImagesSchema";
import { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("publishes resolved Artwork layers for discovery and production without leaking Material UIDs", () => {
	const pack = GamePackSchema.parse({
		projectId: studioTestConfig.meta.id,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 0,
		config: {
			...studioTestConfig,
			materials: [
				createTestMaterial("surface:base", "art:base"),
				createTestMaterial("surface:overlay", "art:overlay"),
			],
			items: {
				line: {
					...studioTestConfig.items.water,
					uid: "line",
					progress: "default",
					title: "discovery-01",
					artwork: {
						default: [
							"surface:base",
							"surface:overlay",
						],
						scale: 0.7,
					},
					lines: [
						{
							uid: "line-start",
							title: "Produce",
							input: [],
							rules: [],
							runtimeMs: 0,
						},
					],
				},
			},
			templates: [
				{
					uid: "initial",
					title: "line",
					atmosphereUid: "atmosphere:default",
					width: 2,
					height: 2,
					board: [
						{
							itemUid: "line",
							x: 0,
							y: 0,
						},
					],
				},
			],
		},
		resources: [
			"art:base",
			"art:overlay",
		].map((uid) => ({
			uid,
			title: uid,
			type: "artwork",
			size: 1,
			version: "a".repeat(64),
		})),
	});
	const props = {
		pack,
		packUrl: "https://example.com/game/pack.json",
		packHash: "b".repeat(64),
		images: WebsiteImagesSchema.parse(
			Object.fromEntries(
				WebsiteImagesSchema.keyType.options.map((role) => [
					role,
					"art:base",
				]),
			),
		),
	};
	const projection = WebsitePlaygroundSchema.parse(readWebsitePlaygroundFn(props));
	const expected = {
		default: [
			"art:base",
			"art:overlay",
		],
		scale: 0.7,
	};
	expect(projection.discoveries["discovery-01"]?.artwork).toEqual(expected);
	expect(projection.production?.item.artwork).toEqual(expected);
	const missing = readWebsitePlaygroundFn({
		...props,
		pack: {
			...pack,
			config: {
				...pack.config,
				materials: [
					createTestMaterial("surface:base", "surface:overlay"),
				],
			},
		},
	});
	expect(missing.discoveries).toEqual({});
	expect(missing.production).toBeUndefined();
});
