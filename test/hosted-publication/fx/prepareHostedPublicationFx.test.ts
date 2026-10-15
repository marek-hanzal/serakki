import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { createHash } from "node:crypto";
import { Effect, FileSystem, Path, Result } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";
import { HostedPublicationSchema } from "~/hosted-publication/schema/HostedPublicationSchema";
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
			const before = yield* fs.readFileString(path.join(input, "game.json"));
			for (const outputDirectory of [
				alias,
				path.join(alias, "publication"),
			]) {
				const failure = yield* Effect.result(
					prepareHostedPublicationFx({
						sources: [
							{
								input,
								isDefault: true,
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
				expect(yield* fs.readFileString(path.join(input, "game.json"))).toBe(before);
			}
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("rejects output or pending overlap before deleting any source project", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();
			const input = yield* writeTestGameProjectFx(path.join(root, "source"), config);
			const before = yield* fs.readFileString(path.join(input, "game.json"));
			const ancestorFailure = yield* Effect.result(
				prepareHostedPublicationFx({
					sources: [
						{
							input,
							isDefault: true,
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
			expect(yield* fs.readFileString(path.join(input, "game.json"))).toBe(before);
			const pendingInput = yield* writeTestGameProjectFx(
				path.join(root, "publication.pending"),
				config,
			);
			const pendingFailure = yield* Effect.result(
				prepareHostedPublicationFx({
					sources: [
						{
							input: pendingInput,
							isDefault: true,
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
			expect(yield* fs.readFileString(path.join(pendingInput, "game.json"))).toBe(before);
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"publishes exact media identities to resolvable immutable URLs without authoring project seeds",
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
							isDefault: true,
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
				const first = yield* fs.readFileString(
					path.join(outputDirectory, "publication.json"),
				);
				const publication = HostedPublicationSchema.parse(JSON.parse(first));
				const game = publication.games[0];
				if (game === undefined) throw new Error("Published game is missing.");
				const manifest = yield* fs.readFileString(
					path.join(
						outputDirectory,
						"public",
						decodeURIComponent(new URL(game.packUrl).pathname.slice(1)),
					),
				);
				expect(createHash("sha256").update(manifest).digest("hex")).toBe(
					game.descriptor.contentHash,
				);
				expect(manifest).toBe(
					yield* fs.readFileString(path.join(input, "build", "pack.json")),
				);
				const pack = GamePackSchema.parse(JSON.parse(manifest));
				for (const channel of [
					"premium",
					"public",
					"community",
				]) {
					const metadata = JSON.parse(
						yield* fs.readFileString(
							path.join(outputDirectory, channel, "catalog.json"),
						),
					);
					expect(Object.keys(metadata).sort()).toEqual([
						"channel",
						"serakki",
					]);
					expect(metadata.channel).toBe(channel);
				}
				const resource = pack.resources[0];
				expect(resource?.uid).toBe("hero %A");
				if (resource === undefined) throw new Error("Published media is missing.");
				const url = new URL(readHostedResourceUrlFn(game.packUrl, resource));
				expect(url.origin).toBe(props.origins.public);
				const bytes = yield* fs.readFile(
					path.join(outputDirectory, "public", decodeURIComponent(url.pathname.slice(1))),
				);
				expect(Buffer.from(bytes).toString()).toBe("opaque media");
				expect(resource.version).toBe(createHash("sha256").update(bytes).digest("hex"));
				expect(
					Buffer.from(
						yield* fs.readFile(
							path.join(
								outputDirectory,
								"public",
								"catalog",
								`${resource.version}.avif`,
							),
						),
					),
				).toEqual(Buffer.from(bytes));
				expect(Object.keys(JSON.parse(first))).toEqual([
					"games",
				]);
				yield* prepareHostedPublicationFx(props);
				expect(
					yield* fs.readFileString(path.join(outputDirectory, "publication.json")),
				).toBe(first);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"isolates public and premium files and retains media identity across config-only publications",
		() =>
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
							isDefault: true,
							channel: "public" as const,
						},
						{
							input: other,
							isDefault: false,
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
				const readPublicationFx = () =>
					fs
						.readFileString(path.join(outputDirectory, "publication.json"))
						.pipe(
							Effect.map((body) => HostedPublicationSchema.parse(JSON.parse(body))),
						);
				const readPackFx = (url: string) =>
					fs
						.readFileString(
							path.join(
								outputDirectory,
								new URL(url).origin === props.origins.public ? "public" : "premium",
								decodeURIComponent(new URL(url).pathname.slice(1)),
							),
						)
						.pipe(Effect.map((body) => GamePackSchema.parse(JSON.parse(body))));
				yield* prepareHostedPublicationFx(props);
				const first = yield* readPublicationFx();
				const firstGame = first.games[0];
				const otherGame = first.games[1];
				if (!firstGame || !otherGame) throw new Error("Expected both published games.");
				const firstPack = yield* readPackFx(firstGame.packUrl);
				const otherPack = yield* readPackFx(otherGame.packUrl);
				expect(new URL(firstGame.packUrl).origin).toBe(props.origins.public);
				expect(new URL(otherGame.packUrl).origin).toBe(props.origins.premium);
				for (const [game, opposite] of [
					[
						firstGame,
						"premium",
					],
					[
						otherGame,
						"public",
					],
				] as const)
					expect(
						yield* fs.exists(
							path.join(
								outputDirectory,
								opposite,
								decodeURIComponent(new URL(game.packUrl).pathname.slice(1)),
							),
						),
					).toBe(false);
				expect(firstPack.resources[0]?.version).toBe(otherPack.resources[0]?.version);
				expect(firstPack.resources).toEqual(otherPack.resources);
				const firstResource = firstPack.resources[0];
				const otherResource = otherPack.resources[0];
				if (!firstResource || !otherResource)
					throw new Error("Expected both resource inventories.");
				const mediaUrl = readHostedResourceUrlFn(firstGame.packUrl, firstResource);
				expect(mediaUrl).not.toBe(
					readHostedResourceUrlFn(otherGame.packUrl, otherResource),
				);
				yield* writeTestGameProjectFx(input, {
					...config,
					meta: {
						...config.meta,
						title: "Changed config",
					},
				});
				yield* prepareHostedPublicationFx(props);
				const next = yield* readPublicationFx();
				const nextGame = next.games[0];
				if (!nextGame) throw new Error("Expected updated game.");
				const nextPack = yield* readPackFx(nextGame.packUrl);
				expect(nextGame.packUrl).toBe(firstGame.packUrl);
				expect(nextGame.descriptor.contentHash).not.toBe(firstGame.descriptor.contentHash);
				expect(nextPack.resources).toEqual(firstPack.resources);
				expect(readHostedResourceUrlFn(nextGame.packUrl, firstResource)).toBe(mediaUrl);
				expect(next.games[1]).toEqual(otherGame);
				const publicationHash = createHash("sha256")
					.update(
						yield* fs.readFileString(path.join(outputDirectory, "publication.json")),
					)
					.digest("hex");
				expect(
					JSON.parse(
						yield* fs.readFileString(
							path.join(
								outputDirectory,
								"public",
								"publication-receipts",
								`${publicationHash}.json`,
							),
						),
					),
				).toEqual({
					hash: publicationHash,
				});
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"rejects duplicate game identity before replacing the prior complete publication",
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
							isDefault: true,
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
				const before = yield* fs.readFileString(
					path.join(outputDirectory, "publication.json"),
				);
				const failure = yield* Effect.result(
					prepareHostedPublicationFx({
						...props,
						sources: [
							...props.sources,
							{
								input,
								isDefault: false,
								channel: "premium" as const,
							},
						],
					}),
				);
				expect(Result.isFailure(failure)).toBe(true);
				expect(
					yield* fs.readFileString(path.join(outputDirectory, "publication.json")),
				).toBe(before);
			}).pipe(Effect.provide(NodeServices.layer)),
	);
});
