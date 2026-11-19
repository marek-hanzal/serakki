import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { assertGameConfigValidFx } from "~studio/game-config-compiler/fx/assertGameConfigValidFx";
import { compileGameDirectoryFx } from "~studio/game-config-compiler/fx/compileGameDirectoryFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import type { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import {
	StudioTestUids,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";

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
				uid: StudioTestUids.hero,
				type: "image",
				title: "Hero",
			},
			{
				uid: StudioTestUids.waterArtwork,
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
	for (const [uid, issueCode, bound] of [
		[
			0,
			"too_small",
			">=1",
		],
		[
			-1,
			"too_small",
			">=1",
		],
		[
			0x1_0000_0000,
			"too_big",
			"<=4294967295",
		],
	] as const) {
		it.effect(`blocks invalid numeric resource UID ${uid} before opening bodies`, () =>
			Effect.gen(function* () {
				const resources = [
					{
						uid,
						type: "image" as const,
						title: "Invalid resource",
					},
				];
				for (const skipValidation of [
					false,
					true,
				]) {
					const { compilation, projectPath } = yield* compileProjectFx(
						resources,
						skipValidation,
					);
					const errors = compilation.diagnostics.filter(
						({ severity }) => severity === "error",
					);
					expect(errors).toEqual([
						{
							code: "source:schema-invalid",
							severity: "error",
							path: [
								"resources",
								2,
								"uid",
							],
							source: projectPath,
							issueCode,
							message: expect.stringContaining(bound),
						},
						{
							code: "config:schema",
							severity: "error",
							path: [],
							source: undefined,
							issueCode: "invalid_type",
							message: "Invalid input: expected object, received undefined",
						},
					]);
					expect(compilation.resources).toEqual([]);
					const error = yield* assertGameConfigValidFx(compilation).pipe(Effect.flip);
					expect(error).toBeInstanceOf(GameValidationError);
					expect(error.diagnostics).toEqual(errors);
				}
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
	}

	it.effect("preserves exact UIDs with distinct typed source paths", () =>
		Effect.gen(function* () {
			const resources = [
				{
					uid: 6001,
					type: "artwork",
					title: "Artwork",
				},
				{
					uid: 6002,
					type: "image",
					title: "Image",
				},
				{
					uid: 6003,
					type: "music",
					title: "Music",
				},
				{
					uid: 6004,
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
		}).pipe(Effect.provide(TestNodeServicesLayer)),
	);
});
