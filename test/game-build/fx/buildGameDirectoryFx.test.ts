import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { hashGameDirectoryFx } from "~/game-directory/fx/hashGameDirectoryFx";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import { writeGameProjectFixtureFx } from "./buildGameDirectoryFx.test/gameProjectFixture";

describe("directory game build", () => {
	it.effect("rejects a flat media collision before touching the previous pack", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const projectPath = path.join(input, "project.json");
			const project = ProjectSchema.parse(JSON.parse(yield* fs.readFileString(projectPath)));
			project.resources.push({
				uid: "A",
				type: "image",
				title: "Image A",
			});
			yield* fs.writeFileString(path.join(input, "image", "A.avif"), "image original");
			yield* fs.writeFileString(path.join(input, "image", "A.pack.avif"), "image prepared");
			yield* fs.writeFileString(projectPath, JSON.stringify(project));
			const buildFx = buildGameDirectoryFx({
				input,
			});
			const previous = yield* buildFx;

			project.resources.push({
				uid: "%41",
				type: "material",
				title: "Material bake",
			});
			yield* fs.makeDirectory(path.join(input, "material"), {
				recursive: true,
			});
			yield* fs.writeFileString(path.join(input, "material", "%41.avif"), "different bake");
			yield* fs.writeFileString(projectPath, JSON.stringify(project));
			const result = yield* Effect.result(buildFx);
			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: [
						{
							issueCode: "resource-path-collision",
							path: [
								"resources",
								project.resources.length - 1,
								"uid",
							],
							message: expect.stringContaining('"A" and "%41"'),
						},
					],
				},
			});
			expect(yield* fs.readFileString(path.join(previous.build, "%41.avif"))).toBe(
				"image prepared",
			);
			expect(yield* hashGameDirectoryFx(previous.build)).toBe(previous.contentHash);
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"compiles a flat pack, preserves source media and excludes Studio sources and unused Music",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const sources = [
					"artwork/item-water.avif",
					"image/hero.avif",
					"music/theme.ogg",
					"music/night-theme.ogg",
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
				expect(admitted.config.translations?.cs).toEqual([
					{
						target: {
							type: "item",
							itemUid: "water",
							field: "title",
						},
						value: "Water",
						translation: "Voda",
					},
				]);
				expect(admitted.config.cursors).toEqual({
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
				});
				expect(admitted.config.music?.playlists.start?.tracks).toEqual([
					"theme",
				]);
				expect(admitted.config.music?.defaultPlaylistUid).toBe("start");
				expect(admitted.config.music?.playlists).toEqual({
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
				});
				expect(admitted.contentHash).toBe(result.contentHash);
				expect((yield* fs.readDirectory(result.build)).sort()).toEqual([
					"hero.avif",
					"item-water.avif",
					"job-start.ogg",
					"night-theme.ogg",
					"pack.json",
					"theme.ogg",
				]);
				const packed = JSON.parse(
					yield* fs.readFileString(path.join(result.build, "pack.json")),
				);
				expect(JSON.stringify(packed.config)).toBe(
					JSON.stringify(normalizeGameConfigFn(admitted.config)),
				);
				expect(packed.config.items.water.uid).toBe("water");
				expect(packed.resources.every((resource: object) => !("url" in resource))).toBe(
					true,
				);
				expect(result).toMatchObject({
					packageId: "project-game",
					version: "2.3",
					json: 1,
					resources: 5,
				});
				expect(
					yield* Effect.forEach(sources, (source) =>
						fs.readFile(path.join(input, source)),
					),
				).toEqual(original);
				for (const source of sources)
					expect(
						yield* fs.readFile(path.join(result.build, path.basename(source))),
					).toEqual(yield* fs.readFile(path.join(input, source)));
				expect(yield* fs.exists(path.join(result.build, "notes.json"))).toBe(false);
				expect(yield* fs.exists(path.join(result.build, "unused-theme.ogg"))).toBe(false);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"copies prepared visual bytes without conversion and only rewrites changed output",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const source = path.join(input, "artwork", "item-water.avif");
				const prepared = path.join(input, "artwork", "item-water.pack.avif");
				const original = yield* fs.readFile(source);
				const initialBytes = Buffer.from("opaque prepared visual");
				yield* fs.writeFile(prepared, initialBytes);
				const buildFx = buildGameDirectoryFx({
					input,
				});
				const initial = yield* buildFx;
				const output = path.join(initial.build, "item-water.avif");
				expect(yield* fs.readFile(output)).toEqual(initialBytes);
				yield* fs.makeDirectory(path.join(initial.build, "obsolete", "nested"), {
					recursive: true,
				});
				yield* fs.writeFileString(
					path.join(initial.build, "obsolete", "nested", "stale.json"),
					"stale output",
				);
				const writtenAt = (yield* fs.stat(output)).mtime;
				const warm = yield* buildFx;
				expect(yield* fs.exists(path.join(warm.build, "obsolete"))).toBe(false);
				expect(warm.contentHash).toBe(initial.contentHash);
				expect((yield* fs.stat(output)).mtime).toEqual(writtenAt);
				const changed = Buffer.from("changed prepared visual");
				yield* fs.writeFile(prepared, changed);
				const updated = yield* buildFx;
				expect(yield* fs.readFile(output)).toEqual(changed);
				expect(yield* fs.readFile(source)).toEqual(original);
				expect(updated.contentHash).not.toBe(initial.contentHash);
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
				yield* fs.copyFile(resource, path.join(input, "image", "extra.pack.avif"));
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
				yield* fs.remove(path.join(input, "image", "extra.pack.avif"));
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
