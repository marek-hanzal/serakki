import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createHash } from "node:crypto";
import { Effect, FileSystem, Path, Result } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { writeTestGameProjectFx } from "~test/game-directory-support/fx/writeTestGameProjectFx";

const config = GameConfigSchema.parse({
	meta: {
		runtime: "mini",
		id: "project %A",
		title: "Fixture",
		board: {
			width: 1,
			height: 1,
		},
	},
	resources: {
		hero: "hero %A",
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

describe("hosted publication", () => {
	it.effect("rejects physical case aliases before deleting source directories", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();
			const input = yield* writeTestGameProjectFx(path.join(root, "source"), config);
			const alias = path.join(root, "SOURCE");
			// The regression is specific to case-insensitive filesystems; no aliases are created.
			if (!(yield* fs.exists(alias))) return;
			const before = yield* fs.readFileString(path.join(input, "project.json"));
			for (const outputDirectory of [
				alias,
				path.join(alias, "publication"),
			]) {
				const failure = yield* Effect.result(
					prepareHostedPublicationFx({
						sources: [
							{
								input,
								channel: "public" as const,
							},
						],
						origins: {
							public: "https://public.example.test",
							premium: "https://premium.example.test",
							community: "https://community.example.test",
						},
						outputDirectory,
					}),
				);
				expect(Result.isFailure(failure)).toBe(true);
				expect(yield* fs.readFileString(path.join(input, "project.json"))).toBe(before);
			}
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("rejects output or pending overlap before deleting any source project", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();
			const input = yield* writeTestGameProjectFx(path.join(root, "source"), config);
			const before = yield* fs.readFileString(path.join(input, "project.json"));
			const ancestorFailure = yield* Effect.result(
				prepareHostedPublicationFx({
					sources: [
						{
							input,
							channel: "public" as const,
						},
					],
					origins: {
						public: "https://public.example.test",
						premium: "https://premium.example.test",
						community: "https://community.example.test",
					},
					outputDirectory: root,
				}),
			);
			expect(Result.isFailure(ancestorFailure)).toBe(true);
			expect(yield* fs.readFileString(path.join(input, "project.json"))).toBe(before);
			const pendingInput = yield* writeTestGameProjectFx(
				path.join(root, "publication.pending"),
				config,
			);
			const pendingFailure = yield* Effect.result(
				prepareHostedPublicationFx({
					sources: [
						{
							input: pendingInput,
							channel: "public" as const,
						},
					],
					origins: {
						public: "https://public.example.test",
						premium: "https://premium.example.test",
						community: "https://community.example.test",
					},
					outputDirectory: path.join(root, "publication"),
				}),
			);
			expect(Result.isFailure(pendingFailure)).toBe(true);
			expect(yield* fs.readFileString(path.join(pendingInput, "project.json"))).toBe(before);
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"prepares exact current packs and channel metadata without a separate game index",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameProjectFx(path.join(root, "source"), config);
				const outputDirectory = path.join(root, "publication");
				const props = {
					sources: [
						{
							input,
							channel: "public" as const,
						},
					],
					origins: {
						public: "https://public.example.test",
						premium: "https://premium.example.test",
						community: "https://community.example.test",
					},
					outputDirectory,
				};
				const prepared = yield* prepareHostedPublicationFx(props);
				expect(prepared.games).toBe(1);
				const stem = encodeGameProjectFileStemFn(config.meta.id);
				const manifestPath = path.join(outputDirectory, "public", stem, "pack.json");
				const manifest = yield* fs.readFileString(manifestPath);
				expect(manifest).toBe(
					yield* fs.readFileString(path.join(input, "build/pack.json")),
				);
				const pack = GamePackSchema.parse(JSON.parse(manifest));
				const resource = pack.resources[0];
				if (resource === undefined) throw new Error("Missing test resource");
				const packUrl = `${props.origins.public}/${encodeURIComponent(stem)}/pack.json`;
				const mediaUrl = new URL(readHostedResourceUrlFn(packUrl, resource));
				const body = yield* fs.readFile(
					path.join(
						outputDirectory,
						"public",
						decodeURIComponent(mediaUrl.pathname.slice(1)),
					),
				);
				expect(Buffer.from(body).toString()).toBe("opaque media");
				expect(resource.version).toBe(createHash("sha256").update(body).digest("hex"));
				expect(
					yield* fs.readFile(
						path.join(outputDirectory, "public/catalog", `${resource.version}.avif`),
					),
				).toEqual(body);
				for (const channel of [
					"public",
					"premium",
					"community",
				])
					expect(
						JSON.parse(
							yield* fs.readFileString(
								path.join(outputDirectory, channel, "catalog.json"),
							),
						),
					).toMatchObject({
						channel,
					});
				expect((yield* fs.readDirectory(outputDirectory)).sort()).toEqual([
					"community",
					"premium",
					"public",
				]);
				yield* prepareHostedPublicationFx(props);
				expect(yield* fs.readFileString(manifestPath)).toBe(manifest);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("isolates channels and preserves media identity across a config-only rebuild", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();
			const input = yield* writeTestGameProjectFx(path.join(root, "source"), config);
			const other = yield* writeTestGameProjectFx(path.join(root, "other"), {
				...config,
				meta: {
					...config.meta,
					id: "project %a",
				},
			});
			const outputDirectory = path.join(root, "publication");
			const props = {
				sources: [
					{
						input,
						channel: "public" as const,
					},
					{
						input: other,
						channel: "premium" as const,
					},
				],
				origins: {
					public: "https://public.example.test",
					premium: "https://premium.example.test",
					community: "https://community.example.test",
				},
				outputDirectory,
			};
			const firstPath = path.join(
				outputDirectory,
				"public",
				encodeGameProjectFileStemFn(config.meta.id),
				"pack.json",
			);
			const otherPath = path.join(
				outputDirectory,
				"premium",
				encodeGameProjectFileStemFn("project %a"),
				"pack.json",
			);
			yield* prepareHostedPublicationFx(props);
			const first = yield* fs.readFileString(firstPath);
			const otherBefore = yield* fs.readFileString(otherPath);
			const firstPack = GamePackSchema.parse(JSON.parse(first));
			expect(
				yield* fs.exists(
					path.join(
						outputDirectory,
						"premium",
						encodeGameProjectFileStemFn(config.meta.id),
						"pack.json",
					),
				),
			).toBe(false);
			expect(
				yield* fs.exists(
					path.join(
						outputDirectory,
						"public",
						encodeGameProjectFileStemFn("project %a"),
						"pack.json",
					),
				),
			).toBe(false);
			yield* writeTestGameProjectFx(input, {
				...config,
				meta: {
					...config.meta,
					title: "Changed config",
				},
			});
			yield* prepareHostedPublicationFx(props);
			const next = yield* fs.readFileString(firstPath);
			expect(next).not.toBe(first);
			expect(GamePackSchema.parse(JSON.parse(next)).resources).toEqual(firstPack.resources);
			expect(yield* fs.readFileString(otherPath)).toBe(otherBefore);
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"rejects duplicate project identity without replacing the previous admitted output",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameProjectFx(path.join(root, "source"), config);
				const outputDirectory = path.join(root, "publication");
				const props = {
					sources: [
						{
							input,
							channel: "public" as const,
						},
					],
					origins: {
						public: "https://public.example.test",
						premium: "https://premium.example.test",
						community: "https://community.example.test",
					},
					outputDirectory,
				};
				yield* prepareHostedPublicationFx(props);
				const manifestPath = path.join(
					outputDirectory,
					"public",
					encodeGameProjectFileStemFn(config.meta.id),
					"pack.json",
				);
				const before = yield* fs.readFileString(manifestPath);
				const result = yield* Effect.result(
					prepareHostedPublicationFx({
						...props,
						sources: [
							...props.sources,
							{
								input,
								channel: "premium" as const,
							},
						],
					}),
				);
				expect(Result.isFailure(result)).toBe(true);
				expect(yield* fs.readFileString(manifestPath)).toBe(before);
			}).pipe(Effect.provide(NodeServices.layer)),
	);
});
