import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";
import sharp from "sharp";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeGameProjectFixtureFx } from "./buildGameDirectoryFx.test/gameProjectFixture";

describe("directory game build", () => {
	it.effect(
		"compiles a flat pack, preserves source media and excludes Editor sources and unused Music",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const sources = [
					"artwork/item-water.avif",
					"image/hero.avif",
					"music/theme.ogg",
					"sfx/job-start.ogg",
				];
				const original = yield* Effect.forEach(sources, (source) =>
					fs.readFile(path.join(input, source)),
				);
				yield* fs.writeFileString(path.join(input, "notes.json"), "authoring only");
				const result = yield* buildGameDirectoryFx({
					input,
				});
				const admitted = yield* readGameDirectoryFx({
					input: result.build,
				});
				expect(admitted.config.items.water?.artwork.scale).toBe(0.65);
				expect(admitted.contentHash).toBe(result.contentHash);
				expect((yield* fs.readDirectory(result.build)).sort()).toEqual([
					"hero.avif",
					"item-water.avif",
					"job-start.ogg",
					"pack.json",
					"theme.ogg",
				]);
				const packed = JSON.parse(
					yield* fs.readFileString(path.join(result.build, "pack.json")),
				);
				expect(packed.config.items.water.uid).toBe("water");
				expect(packed.resources.every((resource: object) => !("url" in resource))).toBe(
					true,
				);
				expect(result).toMatchObject({
					packageId: "project-game",
					version: "2.3",
					json: 1,
					resources: 4,
				});
				expect(
					yield* Effect.forEach(sources, (source) =>
						fs.readFile(path.join(input, source)),
					),
				).toEqual(original);
				for (const source of sources.slice(1))
					expect(
						yield* fs.readFile(path.join(result.build, path.basename(source))),
					).toEqual(yield* fs.readFile(path.join(input, source)));
				expect(yield* fs.exists(path.join(result.build, "notes.json"))).toBe(false);
				expect(yield* fs.exists(path.join(result.build, "unused-theme.ogg"))).toBe(false);
				expect(
					yield* Effect.promise(() =>
						sharp(path.join(result.build, "item-water.avif")).metadata(),
					),
				).toMatchObject({
					width: 512,
					height: 512,
					hasAlpha: true,
				});
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"encodes duplicate source bytes once, skips metadata and encoding on warm builds, and only reencodes changed content",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const source = path.join(input, "artwork", "item-water.avif");
				yield* fs.copyFile(source, path.join(input, "artwork", "duplicate.avif"));
				const projectPath = path.join(input, "project.json");
				const project = ProjectSchema.parse(
					JSON.parse(yield* fs.readFileString(projectPath)),
				);
				project.resources.push({
					uid: "duplicate",
					type: "artwork",
					title: "Duplicate",
				});
				yield* fs.writeFileString(projectPath, JSON.stringify(project));
				const encodeFn = vi.spyOn(sharp.prototype, "toBuffer");
				const metadataFn = vi.spyOn(sharp.prototype, "metadata");
				try {
					const initial = yield* buildGameDirectoryFx({
						input,
					});
					yield* fs.makeDirectory(path.join(initial.build, "obsolete", "nested"), {
						recursive: true,
					});
					yield* fs.writeFileString(
						path.join(initial.build, "obsolete", "nested", "stale.json"),
						"stale output",
					);
					expect(encodeFn).toHaveBeenCalledTimes(1);
					expect(metadataFn).toHaveBeenCalledTimes(1);
					const writtenAt = (yield* fs.stat(path.join(initial.build, "item-water.avif")))
						.mtime;
					const warm = yield* buildGameDirectoryFx({
						input,
					});
					expect(yield* fs.exists(path.join(warm.build, "obsolete"))).toBe(false);
					expect(warm.contentHash).toBe(initial.contentHash);
					expect(encodeFn).toHaveBeenCalledTimes(1);
					expect(metadataFn).toHaveBeenCalledTimes(1);
					expect(
						(yield* fs.stat(path.join(warm.build, "item-water.avif"))).mtime,
					).toEqual(writtenAt);
					const changed = yield* Effect.promise(() =>
						sharp({
							create: {
								width: 520,
								height: 520,
								channels: 4,
								background: "blue",
							},
						})
							.avif({
								lossless: true,
								effort: 0,
							})
							.toBuffer(),
					);
					encodeFn.mockClear();
					metadataFn.mockClear();
					yield* fs.writeFile(source, changed);
					const updated = yield* buildGameDirectoryFx({
						input,
					});
					expect(encodeFn).toHaveBeenCalledTimes(1);
					expect(metadataFn).toHaveBeenCalledTimes(1);
					expect(updated.contentHash).not.toBe(initial.contentHash);
				} finally {
					encodeFn.mockRestore();
					metadataFn.mockRestore();
				}
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"removes stale output files after a source deletion and leaves a previous output intact on invalid source",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const resource = path.join(input, "image", "extra.avif");
				yield* fs.copyFile(path.join(input, "image", "hero.avif"), resource);
				const projectPath = path.join(input, "project.json");
				const project = ProjectSchema.parse(
					JSON.parse(yield* fs.readFileString(projectPath)),
				);
				project.resources.push({
					uid: "extra",
					type: "image",
					title: "Extra",
				});
				yield* fs.writeFileString(projectPath, JSON.stringify(project));
				const initial = yield* buildGameDirectoryFx({
					input,
				});
				yield* fs.remove(resource);
				project.resources = project.resources.filter(({ uid }) => uid !== "extra");
				yield* fs.writeFileString(projectPath, JSON.stringify(project));
				const current = yield* buildGameDirectoryFx({
					input,
				});
				expect(yield* fs.exists(path.join(current.build, "extra.avif"))).toBe(false);
				expect(yield* fs.exists(path.join(current.build, "extra.json"))).toBe(false);
				expect(current.contentHash).not.toBe(initial.contentHash);
				yield* fs.writeFileString(path.join(input, "project.json"), "{ invalid");
				expect(
					yield* Effect.result(
						buildGameDirectoryFx({
							input,
						}),
					),
				).toMatchObject({
					_tag: "Failure",
				});
				expect(
					(yield* readGameDirectoryFx({
						input: current.build,
					})).contentHash,
				).toBe(current.contentHash);
			}).pipe(Effect.provide(NodeServices.layer)),
	);
});
