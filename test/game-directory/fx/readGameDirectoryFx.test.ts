import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

const config = GameConfigSchema.parse({
	meta: {
		runtime: "game",
		id: "fixture",
		title: "Fixture",
		board: {
			width: 1,
			height: 1,
		},
	},
	resources: {
		hero: "hero",
	},
	templates: [
		{
			uid: "initial",
			title: "Initial",
			width: 1,
			height: 1,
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
	items: {},
});

describe("game directory admission", () => {
	it.effect(
		"reads opaque media without decoding and keeps authoring extras outside exact identity",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				yield* writeTestGameDirectoryFx(root, config);
				const before = yield* readGameDirectoryFx({
					input: root,
				});
				expect(before.resources).toMatchObject([
					{
						uid: "hero",
						type: "image",
						metadata: {
							title: "hero",
						},
					},
				]);
				yield* fs.makeDirectory(path.join(root, "notes"));
				yield* fs.writeFileString(path.join(root, "notes", "note.json"), "authoring only");
				expect(
					(yield* readGameDirectoryFx({
						input: root,
					})).contentHash,
				).toBe(before.contentHash);
				yield* fs.writeFileString(
					path.join(root, "image", "hero.json"),
					JSON.stringify({
						title: "Changed",
					}),
				);
				expect(
					(yield* readGameDirectoryFx({
						input: root,
					})).contentHash,
				).not.toBe(before.contentHash);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"rejects incompatible runtime and incorrectly addressed package before a game is loaded",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const root = yield* fs.makeTempDirectoryScoped();
				yield* writeTestGameDirectoryFx(root, config);
				expect(
					yield* Effect.result(
						readGameDirectoryFx({
							input: root,
							runtime: "mini",
						}),
					),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "GameRuntimeIncompatibleError",
					},
				});
				expect(
					yield* Effect.result(
						readGameDirectoryFx({
							input: root,
							expectedPackageId: "another",
						}),
					),
				).toMatchObject({
					_tag: "Failure",
				});
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("admits only compatible writer major before exposing configuration or media", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const root = yield* fs.makeTempDirectoryScoped();
			const major = Number(SerakkiAppVersion.split(".")[0]);
			yield* writeTestGameDirectoryFx(
				root,
				config,
				config.meta.id,
				"1.0",
				`${major + 1}.0.0`,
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
					_tag: "GameValidationError",
					diagnostics: expect.arrayContaining([
						expect.objectContaining({
							issueCode: "serakki-version-incompatible",
						}),
					]),
				},
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
