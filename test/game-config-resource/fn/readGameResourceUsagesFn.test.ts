import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("retains every authored resource identity and field path without inventing optional references", () => {
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		cursors: {
			"drag-merge": {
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
				...studioTestConfig.items.water,
				music: "detail-track",
				artwork: {
					...studioTestConfig.items.water.artwork,
					default: [
						"base",
						"overlay",
					],
					effect: {
						artworkUid: "glow",
						color: "#FFD080",
						scale: 1.5,
						intensity: 0.7,
						offsetX: 0,
						offsetY: 0,
						blend: "screen",
					},
				},
				lines: [
					{
						uid: "gather",
						title: "Gather",
						artwork: "line-art",
						runtimeMs: 0,
						input: [],
						rules: [],
					},
				],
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
					"drag-merge",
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
				"item",
				[
					"items",
					"water",
					"artwork",
					"default",
					0,
				],
			],
			[
				"overlay",
				"artwork",
				"item",
				[
					"items",
					"water",
					"artwork",
					"default",
					1,
				],
			],
			[
				"glow",
				"artwork",
				"item",
				[
					"items",
					"water",
					"artwork",
					"effect",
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
					"lines",
					0,
					"artwork",
				],
			],
		]),
	);
	expect(references).toHaveLength(15);
	expect(usages.filter(({ owner }) => owner === "item")).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				ownerId: "water",
				ownerUid: "water",
			}),
		]),
	);
});
