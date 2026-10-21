import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { compileGameDirectoryFx } from "~/game-config-compiler/fx/compileGameDirectoryFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import type { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

const compileProjectFx = Effect.fn("compileProjectFx")(function* (
	resources: ProjectSchema.Type["resources"],
	skipValidation = false,
) {
	const path = yield* Path.Path;
	const input = path.resolve("/portable-project");
	const projectPath = path.join(input, "project.json");
	const snapshot = {
		serakki: SerakkiAppVersion,
		revision: 0,
		version: {
			major: 1,
			minor: 0,
		},
		config: studioTestConfig,
		resources: [
			{
				uid: "hero",
				type: "image",
				title: "Hero",
			},
			{
				uid: "item-water",
				type: "artwork",
				title: "Water",
			},
			...resources,
		],
		notes: {},
	} satisfies ProjectSchema.Type;
	// An exact-path inventory models a case-sensitive host even on macOS.
	const files = new Map([
		[
			projectPath,
			JSON.stringify(snapshot),
		],
		...snapshot.resources.flatMap(
			({
				uid,
				type,
			}): Array<
				[
					string,
					string,
				]
			> =>
				(type === "artwork" || type === "image"
					? [
							`${uid}.avif`,
							`${uid}.pack.avif`,
						]
					: [
							`${uid}.ogg`,
						]
				).map((file) => [
					path.join(input, type, file),
					"opaque body",
				]),
		),
	]);
	const directories = new Set(Array.from(files.keys(), (file) => path.dirname(file)));
	const compilation = yield* compileGameDirectoryFx({
		input,
		skipValidation,
	}).pipe(
		Effect.provideService(
			FileSystem.FileSystem,
			FileSystem.makeNoop({
				exists: (file) => Effect.succeed(files.has(file) || directories.has(file)),
				readDirectory: (directory) =>
					Effect.succeed(
						Array.from(files.keys())
							.filter((file) => path.dirname(file) === directory)
							.map((file) => path.basename(file)),
					),
				readFileString: (file) =>
					file === projectPath
						? Effect.succeed(JSON.stringify(snapshot))
						: Effect.die("Source admission must not open a resource body."),
				readFile: () => Effect.die("Source admission must not open a resource body."),
			}),
		),
	);
	return {
		compilation,
		projectPath,
		input,
	};
});

describe("compileGameDirectoryFx portable resource admission", () => {
	for (const [first, second, firstBody] of [
		[
			"Foo",
			"FOO",
			"Foo.avif",
		],
		[
			"caf\u00e9",
			"cafe\u0301",
			"caf\u00e9.avif",
		],
		[
			"foo",
			"foo.pack",
			"foo.pack.avif",
		],
	]) {
		it.effect(`blocks declared Image filename aliases: ${first} / ${second}`, () =>
			Effect.gen(function* () {
				const resources = [
					first,
					second,
				].map((uid) => ({
					uid,
					type: "image" as const,
					title: uid,
				}));
				for (const skipValidation of [
					false,
					true,
				]) {
					const { compilation, projectPath, input } = yield* compileProjectFx(
						resources,
						skipValidation,
					);
					const path = yield* Path.Path;
					const errors = compilation.diagnostics.filter(
						({ severity }) => severity === "error",
					);
					expect(errors).toEqual([
						{
							code: "source:schema-invalid",
							severity: "error",
							path: [
								"resources",
								3,
								"uid",
							],
							source: projectPath,
							issueCode: "resource-path-collision",
							message: expect.stringContaining(
								JSON.stringify(path.join(input, "image", firstBody)),
							),
						},
					]);
					expect(errors[0]?.message).toContain(
						JSON.stringify(path.join(input, "image", `${second}.avif`)),
					);
					const error = yield* assertGameConfigValidFx(compilation).pipe(Effect.flip);
					expect(error).toBeInstanceOf(GameValidationError);
					expect(error.diagnostics).toEqual(errors);
				}
			}).pipe(Effect.provide(NodeServices.layer)),
		);
	}

	it.effect("preserves exact UIDs with distinct typed source paths", () =>
		Effect.gen(function* () {
			const resources = [
				{
					uid: "Foo",
					type: "artwork",
					title: "Artwork",
				},
				{
					uid: "FOO",
					type: "image",
					title: "Image",
				},
				{
					uid: "foo",
					type: "music",
					title: "Music",
				},
				{
					uid: "fOO",
					type: "sfx",
					title: "SFX",
				},
			] satisfies ProjectSchema.Type["resources"];
			const { compilation } = yield* compileProjectFx(resources);
			yield* assertGameConfigValidFx(compilation);
			expect(
				compilation.resources.slice(2).map(({ uid, type }) => ({
					uid,
					type,
				})),
			).toEqual(
				resources.map(({ uid, type }) => ({
					uid,
					type,
				})),
			);
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
