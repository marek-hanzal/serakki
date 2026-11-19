import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { collectSourceFilesFx } from "~studio/game-config-source/fx/collectSourceFilesFx";

describe("collectSourceFilesFx", () => {
	it.effect("collects only the current portable project allowlist", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fileSystem.makeTempDirectoryScoped();
			const project = path.join(root, "project");
			const writeFiles = (directory: string, files: ReadonlyArray<string>) =>
				Effect.forEach(files, (relative) => {
					const destination = path.join(directory, relative);
					return fileSystem
						.makeDirectory(path.dirname(destination), {
							recursive: true,
						})
						.pipe(Effect.andThen(fileSystem.writeFileString(destination, "{}")));
				});

			yield* writeFiles(project, [
				"project.json",
				"artwork/kept.avif",
				"artwork/kept.webp",
				"artwork/ignored.png",
				"image/hero.avif",
				"image/hero.webp",
				"image/nested/ignored.avif",
				"material/2574605742.bin",
				"material/ignored.avif",
				"material/ignored.f16",
				"material/ignored.BIN",
				"material/nested/ignored.bin",
				"music/theme.ogg",
				"music/ignored.OGG",
				"music/nested/ignored.ogg",
				"sfx/job-start.ogg",
				"sfx/ignored.mp3",
				"ignored.json",
				"ignored.avif",
			]);
			const collectRelative = (directory: string) =>
				collectSourceFilesFx({
					input: directory,
				}).pipe(
					Effect.map(({ json, resources }) => ({
						json: json.map((file) =>
							path.relative(directory, file).split(path.sep).join("/"),
						),
						resources: resources.map((file) =>
							path.relative(directory, file).split(path.sep).join("/"),
						),
					})),
				);

			const result = yield* collectRelative(project);

			expect(result).toEqual({
				json: [
					"project.json",
				],
				resources: [
					"artwork/kept.avif",
					"image/hero.avif",
					"material/2574605742.bin",
					"music/theme.ogg",
					"sfx/job-start.ogg",
				],
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
