import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect, FileSystem, Path } from "effect";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { writeTestGameProjectFx } from "~test/game-directory-support/fx/writeTestGameProjectFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const BuildTestUids = {
	water: 101,
	initial: 201,
	atmosphere: 301,
	hero: 401,
	waterArtwork: 402,
	waterMaterial: 501,
	startPlaylist: 601,
	nightPlaylist: 602,
	theme: 701,
	nightTheme: 702,
	jobStart: 703,
	unusedTheme: 704,
	extra: 705,
} as const;

export const writeGameProjectFixtureFx = Effect.fn("writeGameProjectFixtureFx")(function* () {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const input = yield* fileSystem.makeTempDirectoryScoped();
	const config = GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			createTestMaterial(BuildTestUids.waterMaterial, BuildTestUids.waterArtwork),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: BuildTestUids.atmosphere,
				title: "Default",
			},
		],
		cursors: {
			action: {
				artwork: BuildTestUids.waterArtwork,
				hotspotX: 33,
				hotspotY: 24,
			},
			wait: {
				artwork: BuildTestUids.waterArtwork,
				hotspotX: 50,
				hotspotY: 50,
			},
			default: {
				artwork: BuildTestUids.waterArtwork,
				hotspotX: 12,
				hotspotY: 34,
			},
		},
		translations: {
			cs: [
				{
					target: {
						type: "item",
						itemUid: BuildTestUids.water,
						field: "title",
					},
					value: "Water",
					translation: "Voda",
				},
			],
		},
		meta: {
			id: "project-game",
			title: "Project game",
			defaultSpaceSize: {
				width: 2,
				height: 2,
			},
		},
		resources: {
			hero: BuildTestUids.hero,
		},
		music: {
			defaultPlaylistUid: BuildTestUids.startPlaylist,

			playlists: {
				[BuildTestUids.startPlaylist]: {
					title: "Start",
					tracks: [
						BuildTestUids.theme,
					],
				},

				[BuildTestUids.nightPlaylist]: {
					title: "Night",
					tracks: [
						BuildTestUids.nightTheme,
					],
				},
			},
		},
		sfx: {
			events: {
				"job:started": BuildTestUids.jobStart,
			},
		},
		spaces: [
			{
				atmosphereUid: BuildTestUids.atmosphere,
				uid: BuildTestUids.initial,
				title: "Initial",
				width: 2,
				height: 2,
				board: [],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: BuildTestUids.initial,
			initialSpaceUids: [
				BuildTestUids.initial,
			],
		},
		items: {
			[BuildTestUids.water]: {
				ui: "detail",
				trigger: "open",
				...timeConditions({
					daytime: 1001,
					daytimeRuleSet: 1002,
					nighttime: 1003,
					nighttimeRuleSet: 1004,
				}),
				uid: BuildTestUids.water,
				title: "Water",
				description: "Water",
				artwork: {
					materialUid: BuildTestUids.waterMaterial,
					scale: 0.65,
				},
			},
		},
	});
	yield* writeTestGameProjectFx(input, config, config.meta.id, "2.3");
	const artwork = new TextEncoder().encode("opaque Artwork source and prepared bytes");
	const image = new TextEncoder().encode("opaque Image source and prepared bytes");
	yield* fileSystem.writeFile(
		path.join(input, "artwork", `${BuildTestUids.waterArtwork}.avif`),
		artwork,
	);
	yield* fileSystem.writeFile(path.join(input, "image", `${BuildTestUids.hero}.avif`), image);
	yield* fileSystem.writeFile(
		path.join(input, "artwork", `${BuildTestUids.waterArtwork}.pack.avif`),
		artwork,
	);
	yield* fileSystem.writeFile(
		path.join(input, "image", `${BuildTestUids.hero}.pack.avif`),
		image,
	);
	yield* fileSystem.writeFileString(
		path.join(input, "music", `${BuildTestUids.unusedTheme}.ogg`),
		"unused music",
	);
	const projectPath = path.join(input, "project.json");
	const project = ProjectSchema.parse(JSON.parse(yield* fileSystem.readFileString(projectPath)));
	project.resources.push({
		uid: BuildTestUids.unusedTheme,
		type: "music",
		title: "Unused theme",
	});
	yield* fileSystem.writeFileString(projectPath, JSON.stringify(project));

	return input;
});
