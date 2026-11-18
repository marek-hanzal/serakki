import { writeTestGameProjectFx } from "~test/game-directory-support/fx/writeTestGameProjectFx";
import { hashGameDirectoryFx } from "~/game-directory/fx/hashGameDirectoryFx";
import { vi } from "vitest";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { GameDirectoryTestUids as U } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	meta: {
		id: "fixture",
		title: "Fixture",
		defaultSpaceSize: {
			width: 64,
			height: 64,
		},
	},
	resources: {
		hero: U.hero,
	},
	spaces: [
		{
			atmosphereUid: U.atmosphere,
			uid: U.initial,
			title: "Initial",
			width: 64,
			height: 64,
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: U.initial,
		initialSpaceUids: [
			U.initial,
		],
	},
	items: {},
});

describe("compiled game admission", () => {
	it.effect("admits 64-cell axes and rejects oversized fallback and Space boards", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();

			yield* writeTestGameDirectoryFx(root, config);
			const loaded = yield* readGameDirectoryFx({
				input: root,
			});
			expect(loaded.config.meta.defaultSpaceSize).toEqual(config.meta.defaultSpaceSize);
			expect(loaded.config.spaces).toEqual(compileGameConfigFn(config).spaces);
			const packPath = path.join(root, "pack.json");
			const source = yield* fs.readFileString(packPath);
			for (const target of [
				"fallback",
				"template",
			]) {
				const pack = JSON.parse(source);
				const board =
					target === "fallback"
						? pack.config.meta.defaultSpaceSize
						: pack.config.spaces[0];
				board.width = 65;
				board.height = 65;
				yield* fs.writeFileString(packPath, JSON.stringify(pack));
				expect(
					yield* Effect.result(
						readGameDirectoryFx({
							input: root,
						}),
					),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						name: "ZodError",
						issues: expect.arrayContaining([
							expect.objectContaining({
								code: "too_big",
								maximum: 64,
								path: [
									"config",
									target === "fallback" ? "meta" : "spaces",
									target === "fallback" ? "defaultSpaceSize" : 0,
									"width",
								],
							}),
						]),
					},
				});
			}
		}).pipe(Effect.provide(TestNodeServicesLayer)),
	);

	it.effect(
		"rejects private Studio sources and never discovers them or opens media on Game load",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				yield* writeTestGameProjectFx(root, config);
				expect(
					(yield* Effect.result(
						readGameDirectoryFx({
							input: root,
						}),
					))._tag,
				).toBe("Failure");
				yield* writeTestGameDirectoryFx(root, config);
				yield* fs.writeFileString(path.join(root, "project.json"), "invalid Studio source");
				yield* fs.remove(path.join(root, `${U.hero}.avif`));
				const readFn = vi.fn(fs.readFile);
				const discoverFn = vi.fn(fs.readDirectory);
				const loaded = yield* readGameDirectoryFx({
					input: root,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, {
						...fs,
						readFile: readFn,
						readDirectory: discoverFn,
					}),
				);
				expect(loaded.config.meta.id).toBe(config.meta.id);
				expect(readFn.mock.calls.map(([file]) => path.basename(file))).toEqual([
					"pack.json",
				]);
				expect(discoverFn).not.toHaveBeenCalled();
				expect((yield* Effect.result(hashGameDirectoryFx(root)))._tag).toBe("Failure");
			}).pipe(Effect.provide(TestNodeServicesLayer)),
	);

	it.effect(
		"rejects wrong identity, semantic and resource references and writer major before exposing game input",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				yield* writeTestGameDirectoryFx(root, config);
				const packPath = path.join(root, "pack.json");
				const pack = JSON.parse(yield* fs.readFileString(packPath));
				yield* fs.writeFileString(
					packPath,
					JSON.stringify({
						...pack,
						projectId: "another",
					}),
				);
				expect(
					yield* Effect.result(
						readGameDirectoryFx({
							input: root,
						}),
					),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						name: "ZodError",
						issues: [
							{
								code: "custom",
								message: "Pack identity must match its config.",
								path: [
									"projectId",
								],
							},
						],
					},
				});
				pack.config.spaces[0].atmosphereUid = 999_001;
				pack.resources[0].type = "artwork";
				yield* fs.writeFileString(packPath, JSON.stringify(pack));
				expect(
					yield* Effect.result(
						readGameDirectoryFx({
							input: root,
						}),
					),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "GameValidationError",
						diagnostics: [
							{
								code: "config:missing-reference",
								path: [
									"spaces",
									0,
									"atmosphereUid",
								],
								referenceId: 999_001,
							},
							{
								code: "resource:type-mismatch",
								path: [
									"resources",
									"hero",
								],
								expectedType: "image",
								actualType: "artwork",
							},
						],
					},
				});
				yield* writeTestGameDirectoryFx(
					root,
					config,
					config.meta.id,
					"1.0",
					`${Number(SerakkiAppVersion.split(".")[0]) + 1}.0.0`,
				);
				expect(
					yield* Effect.result(
						readGameDirectoryFx({
							input: root,
						}),
					),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "SerakkiVersionIncompatibleError",
					},
				});
			}).pipe(Effect.provide(TestNodeServicesLayer)),
	);

	it.effect("rejects compiled resource identities reused across types", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();
			yield* writeTestGameDirectoryFx(root, config);
			const packPath = path.join(root, "pack.json");
			const collidingPack = JSON.parse(yield* fs.readFileString(packPath));
			collidingPack.resources.push({
				...collidingPack.resources[0],
				uid: U.hero,
				type: "material",
				title: "Material bake",
			});
			yield* fs.writeFileString(packPath, JSON.stringify(collidingPack));
			expect(
				yield* Effect.result(
					readGameDirectoryFx({
						input: root,
					}),
				),
			).toMatchObject({
				_tag: "Failure",
				failure: {
					name: "ZodError",
					issues: [
						{
							code: "custom",
							message: "Pack resource identities must be unique.",
							path: [
								"resources",
							],
						},
					],
				},
			});
		}).pipe(Effect.provide(TestNodeServicesLayer)),
	);

	it.effect(
		"pins pack metadata and verifies media bytes only at the explicit artifact boundary",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				yield* writeTestGameDirectoryFx(root, config);
				const before = yield* hashGameDirectoryFx(root);
				yield* fs.writeFileString(path.join(root, "unrelated.json"), "ignored");
				expect(yield* hashGameDirectoryFx(root)).toBe(before);
				yield* fs.writeFileString(path.join(root, `${U.hero}.avif`), "edited media");
				expect(
					(yield* readGameDirectoryFx({
						input: root,
					})).contentHash,
				).toBe(before);
				expect((yield* Effect.result(hashGameDirectoryFx(root)))._tag).toBe("Failure");
				const pack = JSON.parse(yield* fs.readFileString(path.join(root, "pack.json")));
				pack.resources[0].title = "Changed";
				yield* fs.writeFileString(path.join(root, "pack.json"), JSON.stringify(pack));
				expect(
					(yield* readGameDirectoryFx({
						input: root,
					})).contentHash,
				).not.toBe(before);
			}).pipe(Effect.provide(TestNodeServicesLayer)),
	);
});
