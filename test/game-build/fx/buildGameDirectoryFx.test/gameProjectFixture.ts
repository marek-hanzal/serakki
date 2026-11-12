import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect, FileSystem, Path } from "effect";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { writeTestGameProjectFx } from "~test/game-directory-support/fx/writeTestGameProjectFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const writeGameProjectFixtureFx = Effect.fn("writeGameProjectFixtureFx")(function* () {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const input = yield* fileSystem.makeTempDirectoryScoped();
	const config = GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			createTestMaterial("item-water", "item-water"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {
			action: {
				artwork: "item-water",
				hotspotX: 33,
				hotspotY: 24,
			},
			wait: {
				artwork: "item-water",
				hotspotX: 50,
				hotspotY: 50,
			},
			default: {
				artwork: "item-water",
				hotspotX: 12,
				hotspotY: 34,
			},
		},
		translations: {
			cs: [
				{
					target: {
						type: "item",
						itemUid: "water",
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
			hero: "hero",
		},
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
						"night-theme",
					],
				},
			},
		},
		sfx: {
			events: {
				"job:started": "job-start",
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "initial",
				title: "Initial",
				width: 2,
				height: 2,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
		items: {
			water: {
				ui: "detail",
				trigger: "open",
				...timeConditions,
				uid: "water",
				title: "Water",
				description: "Water",
				artwork: {
					materialUid: "item-water",
					scale: 0.65,
				},
			},
		},
	});
	yield* writeTestGameProjectFx(input, config, config.meta.id, "2.3");
	const artwork = new TextEncoder().encode("opaque Artwork source and prepared bytes");
	const image = new TextEncoder().encode("opaque Image source and prepared bytes");
	yield* fileSystem.writeFile(path.join(input, "artwork", "item-water.avif"), artwork);
	yield* fileSystem.writeFile(path.join(input, "image", "hero.avif"), image);
	yield* fileSystem.writeFile(path.join(input, "artwork", "item-water.pack.avif"), artwork);
	yield* fileSystem.writeFile(path.join(input, "image", "hero.pack.avif"), image);
	yield* fileSystem.writeFileString(
		path.join(input, "music", "unused-theme.ogg"),
		"unused music",
	);
	const projectPath = path.join(input, "project.json");
	const project = ProjectSchema.parse(JSON.parse(yield* fileSystem.readFileString(projectPath)));
	project.resources.push({
		uid: "unused-theme",
		type: "music",
		title: "Unused theme",
	});
	yield* fileSystem.writeFileString(projectPath, JSON.stringify(project));

	return input;
});
