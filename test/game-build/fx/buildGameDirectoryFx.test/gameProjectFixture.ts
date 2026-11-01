import { constantConditions } from "~test/condition/support/constantConditions";
import { Effect, FileSystem, Path } from "effect";
import { createTestImage } from "~test/image-processing/testImage";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { writeTestGameProjectFx } from "~test/game-directory-support/fx/writeTestGameProjectFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const writeGameProjectFixtureFx = Effect.fn("writeGameProjectFixtureFx")(function* () {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const input = yield* fileSystem.makeTempDirectoryScoped();
	const config = GameConfigSchema.parse({
		materials: [
			createTestMaterial("item-water", "item-water"),
		],
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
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
			playlists: {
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
				ui: "simple-production",
				trigger: "open",
				...constantConditions,
				uid: "water",
				progress: "default",
				title: "Water",
				description: "Water",
				artwork: {
					materialUid: "item-water",
					scale: 0.65,
				},
				lines: [],
			},
		},
	});
	yield* writeTestGameProjectFx(input, config, config.meta.id, "2.3");
	const artwork = yield* Effect.promise(() =>
		createTestImage({
			width: 520,
			height: 520,
			color: [
				230,
				80,
				40,
				128,
			],
		}),
	);
	const image = yield* Effect.promise(() =>
		createTestImage({
			width: 16,
			height: 8,
			color: [
				230,
				80,
				40,
				128,
			],
		}),
	);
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
