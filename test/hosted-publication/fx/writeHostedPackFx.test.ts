import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeHostedPackFx } from "~/hosted-publication/fx/writeHostedPackFx";
import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

describe("exact Build publication", () => {
	it.effect(
		"copies the native pack and flat bodies unchanged, resolving exact UIDs below a preview path",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameDirectoryFx(
					path.join(root, "build"),
					{
						...testGameDirectoryConfig,
						resources: {
							hero: "Hero %A",
						},
					},
					"Project %A",
				);
				const directory = yield* readGameDirectoryFx({
					input,
				});
				const props = {
					directory,
					baseUrl: "http://localhost:4173/__packs",
					outputDirectory: path.join(root, "public"),
				};
				const result = yield* writeHostedPackFx(props);
				const release = path.join(
					props.outputDirectory,
					decodeURIComponent(new URL(result.url).pathname.slice("/__packs/".length)),
				);
				expect(yield* fs.readFile(release)).toEqual(
					yield* fs.readFile(path.join(input, "pack.json")),
				);
				expect(result.hash).toBe(directory.contentHash);
				for (const resource of result.pack.resources) {
					const url = readHostedResourceUrlFn(result.url, resource);
					const target = path.join(
						props.outputDirectory,
						decodeURIComponent(new URL(url).pathname.slice("/__packs/".length)),
					);
					expect(yield* fs.readFile(target)).toEqual(
						yield* fs.readFile(path.join(input, readGameResourcePathFn(resource))),
					);
				}
				expect((yield* fs.readDirectory(path.dirname(release))).sort()).toEqual(
					[
						"pack.json",
						...result.pack.resources.map(readGameResourcePathFn),
					].sort(),
				);
				expect(yield* writeHostedPackFx(props)).toEqual(result);
				expect(
					(yield* fs.readDirectory(props.outputDirectory)).some((entry) =>
						entry.startsWith(".pending"),
					),
				).toBe(false);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"rejects changed Build bytes before publishing a release and removes its temporary copy",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameDirectoryFx(
					path.join(root, "build"),
					testGameDirectoryConfig,
				);
				const directory = yield* readGameDirectoryFx({
					input,
				});
				const resource = directory.resources[0];
				if (resource === undefined) throw new Error("Expected media.");
				yield* fs.writeFileString(resource.path, "changed after admission");
				const outputDirectory = path.join(root, "public");
				expect(
					(yield* Effect.result(
						writeHostedPackFx({
							directory,
							outputDirectory,
							baseUrl: "https://public.example.test",
						}),
					))._tag,
				).toBe("Failure");
				expect(yield* fs.readDirectory(outputDirectory)).toEqual([]);
			}).pipe(Effect.provide(NodeServices.layer)),
	);
});
