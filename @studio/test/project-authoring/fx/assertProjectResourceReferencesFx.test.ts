import { Effect } from "effect";
import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { assertProjectResourceReferencesFx } from "~studio/project-authoring/fx/assertProjectResourceReferencesFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import {
	StudioTestUids,
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

const U = {
	...StudioTestUids,
	music: 2401,
	missing: 2402,
	start: 2501,
	unfinished: 2502,
	line: 2601,
} as const;

const water = studioTestConfig.items[U.water];
const [material] = studioTestConfig.materials;

// The saved project keeps an unfinished playlist and a wrong-type sound from earlier authoring.
const previous = ProjectPayloadSchema.parse({
	projectId: "project",
	title: studioTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	revision: 1,
	createdAtMs: 1,
	updatedAtMs: 1,
	config: {
		...studioTestConfig,
		music: {
			playlists: {
				[U.unfinished]: {
					title: "Unfinished",
					tracks: [
						U.missing,
					],
				},
			},
		},
		sfx: {
			events: {
				"item:moved": U.hero,
			},
		},
	},
	resources: [
		...studioTestResources,
		{
			uid: U.music,
			title: "music",
			type: "music",
			size: 1,
			version: "1",
		},
	],
});

const candidateFn = (patch: Partial<GameConfigSchema.Type>) =>
	prepareGameConfigFn(
		GameConfigSchema.parse({
			...serializeGameConfigFn(previous.config),
			...patch,
		}),
	);

it.each([
	{
		name: "Item Line artwork",
		patch: {
			items: {
				[U.water]: {
					...water,
					production: {
						lines: [
							{
								...createLine({
									uid: U.line,
								}),
								artwork: U.hero,
							},
						],
					},
				},
			},
		},
		message: `["items","${U.water}","production","lines",0,"artwork"]: resource ${U.hero} must be artwork, but its type is image`,
	},
	{
		name: "Material map",
		patch: {
			materials: [
				{
					...material,
					normal: {
						artworkUid: U.hero,
						strength: 1,
						influence: 0.6,
					},
				},
			],
		},
		message: `["materials",0,"normal","artworkUid"]: resource ${U.hero} must be artwork, but its type is image`,
	},
	{
		name: "playlist track",
		patch: {
			music: {
				playlists: {
					...previous.config.music?.playlists,
					[U.start]: {
						title: "Start",
						tracks: [
							U.music,
							U.missing,
						],
					},
				},
			},
		},
		message: `["music","playlists","${U.start}","tracks",1]: resource ${U.missing} must be music, but does not exist in the project`,
	},
	{
		name: "sound event",
		patch: {
			sfx: {
				events: {
					"item:moved": U.music,
				},
			},
		},
		message: `["sfx","events","item:moved"]: resource ${U.music} must be sfx, but its type is music`,
	},
	{
		name: "cursor",
		patch: {
			cursors: {
				wait: {
					artwork: U.hero,
					hotspotX: 0,
					hotspotY: 0,
				},
			},
		},
		message: `["cursors","wait","artwork"]: resource ${U.hero} must be artwork, but its type is image`,
	},
] satisfies {
	readonly name: string;
	readonly patch: Partial<GameConfigSchema.Type>;
	readonly message: string;
}[])(
	"rejects a changed $name reference to a missing or wrong-type resource",
	async ({ patch, message }) => {
		await expect(
			Effect.runPromise(
				assertProjectResourceReferencesFx(candidateFn(patch), previous, "replace-config"),
			),
		).rejects.toThrow(message);
	},
);

it("admits unchanged unfinished audio, renamed playlists and unresolved description images", async () => {
	await Effect.runPromise(
		assertProjectResourceReferencesFx(
			candidateFn({
				items: {
					[U.water]: {
						...water,
						description: `![Missing](image:${U.missing}) ![Wrong type](image:${U.waterArtwork})`,
					},
				},
				music: {
					playlists: {
						[U.unfinished]: {
							title: "Renamed",
							tracks: [
								U.missing,
							],
						},
					},
				},
			}),
			previous,
			"replace-config",
		),
	);
});
