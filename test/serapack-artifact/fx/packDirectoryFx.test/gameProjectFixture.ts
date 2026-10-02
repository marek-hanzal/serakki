import { FileSystem, Path } from "effect";
import { Effect } from "effect";

import { GameProjectJsonSchema } from "~/game-config-source/schema/GameProjectJsonSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import sharp from "sharp";

export const avif = Uint8Array.from(
	Buffer.from(
		"AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAOptZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABDgABAAAAAAAAACAAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAamlwcnAAAABLaXBjbwAAAAxhdjFDgSACAAAAABNjb2xybmNseAABAA0AAIAAAAAUaXNwZQAAAAAAAAABAAAAAQAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEgQIDBAAAAChtZGF0EgAKBzgABhAQ0AIyExAAAEZnrRyQTkutj4EYB7oPBdM=",
		"base64",
	),
);

/** 512 × 128 lossless AVIF with uniform half-opacity for geometry and alpha assertions. */
export const assetAvif = Uint8Array.from(
	Buffer.from(
		"AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAYRtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIAAQAAAAABqAABAAAAAAAAAH4AAgAAAAACJgABAAAAAAAAAC8AAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABhdjAxAAAAABVpbmZlAgAAAAACAABhdjAxAAAAAA5waXRtAAAAAAABAAAAw2lwcnAAAACdaXBjbwAAAAxhdjFDgSACAAAAABNjb2xybmNseAABAA0AAIAAAAAUaXNwZQAAAAAAAAIAAAAAgAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EAHAAAAAAOcGl4aQAAAAABCAAAADhhdXhDAAAAAHVybjptcGVnOm1wZWdCOmNpY3A6c3lzdGVtczphdXhpbGlhcnk6YWxwaGEAAAAAHmlwbWEAAAAAAAAAAgABBIECAwQAAgSFAwaHAAAAGmlyZWYAAAAAAAAADmF1eGwAAgABAAEAAAC1bWRhdBIACgk4Ib//2EBDQAgybxqAAAAAGLRRtPn7gRj8neHl9g+PqJLRAX7C7hA0S9AZwbTKan9FcQ71QN5fGIWB6cw9TGQ2OCjh4mAZwbTKan9FcQ71QN5fGIWB6cw9TGQ2OCjh4mDBtMpqf0VxDvVA3l8YhYHpzD1MZDY4KOHiYBIACgYYIb//2FQyIxoAAAAGvSGCVzDCgAa9IYJXMMKABr0hglcwwoC9IYJXMMKA",
		"base64",
	),
);

export const musicOgg = createTestOggOpusBytesFn();
export const sfxOgg = createTestOggOpusBytesFn();

const config = GameConfigSchema.parse({
	meta: {
		runtime: "mini",
		id: "project-game",
		title: "Project game",
		board: {
			width: 2,
			height: 2,
		},
	},
	resources: {
		hero: "hero",
	},
	music: {
		playlist: [
			"theme",
		],
	},
	sfx: {
		events: {
			"job:started": "job-start",
		},
	},
	templates: [
		{
			uid: "initial",
			title: "Initial",
			width: 2,
			height: 2,
			board: [],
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
		portal: {
			uid: "portal",

			lines: [
				{
					uid: "travel",
					title: "Travel",
					description: "Travel",
					default: true,
					runtimeMs: 0,
					input: [],
					rules: [],
					outcome: [
						{
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "space",
											space: 9,
											rules: [],
										},
									],
								},
							],
						},
					],
				},
			],

			title: "Portal",
			description: "Portal",
			artwork: {
				scale: 1,
				default: [
					"item-water",
				],
			},
		},
		water: {
			maxQueueSize: 1,
			lines: [],

			uid: "water",

			title: "Water",
			description: "Water",
			artwork: {
				scale: 0.65,
				default: [
					"item-water",
				],
			},
		},
	},
});

export const writeGameProjectFixtureFx = Effect.fn("writeGameProjectFixtureFx")(function* () {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const input = yield* fileSystem.makeTempDirectoryScoped();
	const itemDirectory = path.join(input, "items");
	const artwork = path.join(input, "artwork");
	const image = path.join(input, "image");
	const musicDirectory = path.join(input, "music");
	const sfxDirectory = path.join(input, "sfx");
	const { items: authoredItems, ...root } = config;

	yield* fileSystem.makeDirectory(itemDirectory, {
		recursive: true,
	});
	yield* fileSystem.makeDirectory(artwork, {
		recursive: true,
	});
	yield* fileSystem.makeDirectory(image, {
		recursive: true,
	});
	yield* fileSystem.makeDirectory(musicDirectory, {
		recursive: true,
	});
	yield* fileSystem.makeDirectory(sfxDirectory, {
		recursive: true,
	});
	yield* fileSystem.writeFileString(
		path.join(input, "project.json"),
		JSON.stringify({
			serakki: SerakkiAppVersion,
			revision: 1,
		}),
	);
	yield* fileSystem.writeFileString(
		path.join(input, "schema.json"),
		JSON.stringify(GameProjectJsonSchema),
	);
	yield* fileSystem.writeFileString(
		path.join(input, "game.json"),
		JSON.stringify({
			$schema: "./schema.json",
			version: {
				major: 2,
				minor: 3,
			},
			...root,
		}),
	);
	yield* fileSystem.writeFileString(
		path.join(itemDirectory, "water.json"),
		JSON.stringify({
			$schema: "../schema.json",
			item: authoredItems.water,
		}),
	);
	yield* fileSystem.writeFileString(
		path.join(itemDirectory, "portal.json"),
		JSON.stringify({
			$schema: "../schema.json",
			item: authoredItems.portal,
		}),
	);
	yield* fileSystem.writeFile(path.join(image, "hero.avif"), assetAvif);
	yield* fileSystem.writeFile(path.join(musicDirectory, "theme.ogg"), musicOgg);
	yield* fileSystem.writeFile(path.join(musicDirectory, "unused-theme.ogg"), musicOgg);
	yield* fileSystem.writeFile(path.join(sfxDirectory, "job-start.ogg"), sfxOgg);
	for (const [directory, uid, title] of [
		[
			image,
			"hero",
			"Hero",
		],
		[
			artwork,
			"item-water",
			"Water",
		],
		[
			musicDirectory,
			"theme",
			"Editor-only Dusty Plains",
		],
		[
			musicDirectory,
			"unused-theme",
			"Editor-only Quiet Shore",
		],
		[
			sfxDirectory,
			"job-start",
			"Editor-only Workshop Bell",
		],
	] as const)
		yield* fileSystem.writeFileString(
			path.join(directory, `${uid}.json`),
			JSON.stringify({
				title,
			}),
		);
	const squareArtworkAvif = yield* Effect.promise(() =>
		sharp(assetAvif)
			.resize(768, 768, {
				fit: "fill",
			})
			.avif({
				lossless: true,
			})
			.toBuffer(),
	);
	yield* fileSystem.writeFile(path.join(artwork, "item-water.avif"), squareArtworkAvif);

	return input;
});
