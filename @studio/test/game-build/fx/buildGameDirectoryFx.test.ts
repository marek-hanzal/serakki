// long-file: 331 lines; one directory build owner and its publication outcomes.
import {
	studioTestConfig,
	StudioTestUids,
} from "~test/project-authoring/support/studioTestPayload";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { buildGameDirectoryFx } from "~studio/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { hashGameDirectoryFx } from "~studio/game-directory/fx/hashGameDirectoryFx";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import {
	BuildTestUids,
	writeGameProjectFixtureFx,
} from "./buildGameDirectoryFx.test/gameProjectFixture";

describe("directory game build", () => {
	it.effect("rejects an invalid resource UID before touching the previous pack", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const projectPath = path.join(input, "project.json");
			const project = ProjectSchema.parse(JSON.parse(yield* fs.readFileString(projectPath)));
			project.resources.push({
				uid: 7001,
				type: "image",
				title: "Image A",
			});
			yield* fs.writeFileString(path.join(input, "image", "7001.avif"), "image original");
			yield* fs.writeFileString(
				path.join(input, "image", "7001.pack.avif"),
				"image prepared",
			);
			yield* fs.writeFileString(projectPath, JSON.stringify(project));
			const buildFx = buildGameDirectoryFx({
				input,
			});
			const previous = yield* buildFx;

			project.resources.push({
				uid: 0,
				type: "material",
				title: "Material bake",
			});
			yield* fs.makeDirectory(path.join(input, "material"), {
				recursive: true,
			});
			yield* fs.writeFileString(path.join(input, "material", "0.bin"), "different bake");
			yield* fs.writeFileString(projectPath, JSON.stringify(project));
			const result = yield* Effect.result(buildFx);
			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: [
						{
							issueCode: "too_small",
							path: [
								"resources",
								project.resources.length - 1,
								"uid",
							],
							message: expect.stringContaining(">=1"),
						},
						{
							code: "config:schema",
							severity: "error",
							path: [],
							source: undefined,
							issueCode: "invalid_type",
							message: "Invalid input: expected object, received undefined",
						},
					],
				},
			});
			expect(yield* fs.readFileString(path.join(previous.build, "7001.avif"))).toBe(
				"image prepared",
			);
			expect(yield* hashGameDirectoryFx(previous.build)).toBe(previous.contentHash);
		}).pipe(Effect.provide(TestNodeServicesLayer)),
	);

	it.effect(
		"compiles a flat pack, preserves source media and excludes Studio sources and unused Music",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const sources = [
					`artwork/${BuildTestUids.waterArtwork}.avif`,
					`image/${BuildTestUids.hero}.avif`,
					`music/${BuildTestUids.theme}.ogg`,
					`music/${BuildTestUids.nightTheme}.ogg`,
					`sfx/${BuildTestUids.jobStart}.ogg`,
				];
				const original = yield* Effect.forEach(sources, (source) =>
					fs.readFile(path.join(input, source)),
				);
				yield* fs.writeFileString(path.join(input, "draft.json"), "authoring only");
				const result = yield* buildGameDirectoryFx({
					input,
				});
				const admitted = yield* readGameDirectoryFx({
					input: result.build,
				});
				expect(admitted.config.items[BuildTestUids.water]?.artwork.scale).toBe(0.65);
				expect(admitted.config.translations?.cs).toEqual([
					{
						target: {
							type: "item",
							itemUid: BuildTestUids.water,
							field: "title",
						},
						value: "Water",
						translation: "Voda",
					},
				]);
				expect(admitted.config.cursors).toEqual({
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
				});
				expect(
					admitted.config.music?.playlists[BuildTestUids.startPlaylist]?.tracks,
				).toEqual([
					BuildTestUids.theme,
				]);
				expect(admitted.config.music?.defaultPlaylistUid).toBe(BuildTestUids.startPlaylist);
				expect(admitted.config.music?.playlists).toEqual({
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
				});
				expect(admitted.contentHash).toBe(result.contentHash);
				expect((yield* fs.readDirectory(result.build)).sort()).toEqual([
					`${BuildTestUids.hero}.avif`,
					`${BuildTestUids.waterArtwork}.avif`,
					`${BuildTestUids.theme}.ogg`,
					`${BuildTestUids.nightTheme}.ogg`,
					`${BuildTestUids.jobStart}.ogg`,
					"pack.json",
				]);
				const packed = JSON.parse(
					yield* fs.readFileString(path.join(result.build, "pack.json")),
				);
				expect(JSON.stringify(packed.config)).toBe(
					JSON.stringify(normalizeGameConfigFn(admitted.config)),
				);
				expect(packed.config.items[BuildTestUids.water].uid).toBe(BuildTestUids.water);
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
				expect(yield* fs.exists(path.join(result.build, "draft.json"))).toBe(false);
				expect(
					yield* fs.exists(path.join(result.build, `${BuildTestUids.unusedTheme}.ogg`)),
				).toBe(false);
			}).pipe(Effect.provide(TestNodeServicesLayer)),
	);

	it.effect(
		"copies prepared visual bytes without conversion and only rewrites changed output",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const source = path.join(input, "artwork", `${BuildTestUids.waterArtwork}.avif`);
				const prepared = path.join(
					input,
					"artwork",
					`${BuildTestUids.waterArtwork}.pack.avif`,
				);
				const original = yield* fs.readFile(source);
				const initialBytes = Buffer.from("opaque prepared visual");
				yield* fs.writeFile(prepared, initialBytes);
				const buildFx = buildGameDirectoryFx({
					input,
				});
				const initial = yield* buildFx;
				const output = path.join(initial.build, `${BuildTestUids.waterArtwork}.avif`);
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
			}).pipe(Effect.provide(TestNodeServicesLayer)),
	);

	it.effect(
		"removes stale output files after a source deletion and leaves a previous output intact on invalid source",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const resource = path.join(input, "image", `${BuildTestUids.extra}.avif`);
				yield* fs.copyFile(
					path.join(input, "image", `${BuildTestUids.hero}.avif`),
					resource,
				);
				yield* fs.copyFile(
					resource,
					path.join(input, "image", `${BuildTestUids.extra}.pack.avif`),
				);
				const projectPath = path.join(input, "project.json");
				const project = ProjectSchema.parse(
					JSON.parse(yield* fs.readFileString(projectPath)),
				);
				project.resources.push({
					uid: BuildTestUids.extra,
					type: "image",
					title: "Extra",
				});
				yield* fs.writeFileString(projectPath, JSON.stringify(project));
				const initial = yield* buildGameDirectoryFx({
					input,
				});
				yield* fs.remove(resource);
				yield* fs.remove(path.join(input, "image", `${BuildTestUids.extra}.pack.avif`));
				project.resources = project.resources.filter(
					({ uid }) => uid !== BuildTestUids.extra,
				);
				yield* fs.writeFileString(projectPath, JSON.stringify(project));
				const current = yield* buildGameDirectoryFx({
					input,
				});
				expect(
					yield* fs.exists(path.join(current.build, `${BuildTestUids.extra}.avif`)),
				).toBe(false);
				expect(
					yield* fs.exists(path.join(current.build, `${BuildTestUids.extra}.json`)),
				).toBe(false);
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
			}).pipe(Effect.provide(TestNodeServicesLayer)),
	);
});

// Artifact verification stays separate from Game's pack-only admission.
it.effect(
	"verifies declared media while ignoring unrelated files and preserving pack identity",
	() =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();
			yield* writeTestGameDirectoryFx(root, studioTestConfig);
			const before = yield* hashGameDirectoryFx(root);
			yield* fs.writeFileString(path.join(root, "unrelated.json"), "ignored");
			expect(yield* hashGameDirectoryFx(root)).toBe(before);
			const hero = path.join(root, `${StudioTestUids.hero}.avif`);
			yield* fs.writeFileString(hero, "edited media");
			expect(
				(yield* readGameDirectoryFx({
					input: root,
				})).contentHash,
			).toBe(before);
			expect((yield* Effect.result(hashGameDirectoryFx(root)))._tag).toBe("Failure");
			yield* fs.remove(hero);
			expect((yield* Effect.result(hashGameDirectoryFx(root)))._tag).toBe("Failure");
		}).pipe(Effect.provide(TestNodeServicesLayer)),
);
