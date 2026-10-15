import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { createHash } from "node:crypto";
import { Effect, FileSystem, Path, Result } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";
import { HostedPublicationSchema } from "~/hosted-publication/schema/HostedPublicationSchema";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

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
			const input = yield* writeTestGameDirectoryFx(path.join(root, "source"), config);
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
							},
						],
						gameOrigin: "https://game.example.test",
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
			const input = yield* writeTestGameDirectoryFx(path.join(root, "source"), config);
			const before = yield* fs.readFileString(path.join(input, "game.json"));
			const ancestorFailure = yield* Effect.result(
				prepareHostedPublicationFx({
					sources: [
						{
							input,
							isDefault: true,
						},
					],
					gameOrigin: "https://game.example.test",
					outputDirectory: root,
				}),
			);
			expect(Result.isFailure(ancestorFailure)).toBe(true);
			expect(yield* fs.readFileString(path.join(input, "game.json"))).toBe(before);
			const pendingInput = yield* writeTestGameDirectoryFx(
				path.join(root, "publication.pending"),
				config,
			);
			const pendingFailure = yield* Effect.result(
				prepareHostedPublicationFx({
					sources: [
						{
							input: pendingInput,
							isDefault: true,
						},
					],
					gameOrigin: "https://game.example.test",
					outputDirectory: path.join(root, "publication"),
				}),
			);
			expect(Result.isFailure(pendingFailure)).toBe(true);
			expect(yield* fs.readFileString(path.join(pendingInput, "game.json"))).toBe(before);
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"publishes exact media identities to resolvable immutable URLs for Game and Studio",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameDirectoryFx(path.join(root, "source"), config);
				const outputDirectory = path.join(root, "publication");
				const props = {
					sources: [
						{
							input,
							isDefault: true,
						},
					],
					gameOrigin: "https://game.example.test",
					outputDirectory,
				};
				yield* prepareHostedPublicationFx(props);
				const first = yield* fs.readFileString(
					path.join(outputDirectory, "publication.json"),
				);
				const publication = HostedPublicationSchema.parse(JSON.parse(first));
				const resource = publication.games[0]?.resources[0];
				expect(resource?.uid).toBe("hero %A");
				if (resource === undefined) throw new Error("Published media is missing.");
				const url = new URL(resource.url);
				expect(url.origin).toBe(props.gameOrigin);
				const bytes = yield* fs.readFile(
					path.join(outputDirectory, decodeURIComponent(url.pathname.slice(1))),
				);
				expect(Buffer.from(bytes).toString()).toBe("opaque media");
				expect(publication.projects[0]?.project.resources[0]?.version).toBe(
					createHash("sha256").update(bytes).digest("hex"),
				);
				expect(publication.projects[0]?.resources[0]?.url).toBe(resource.url);
				yield* prepareHostedPublicationFx(props);
				expect(
					yield* fs.readFileString(path.join(outputDirectory, "publication.json")),
				).toBe(first);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"rejects duplicate game identity before replacing the prior complete publication",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameDirectoryFx(path.join(root, "source"), config);
				const outputDirectory = path.join(root, "publication");
				const props = {
					sources: [
						{
							input,
							isDefault: true,
						},
					],
					gameOrigin: "https://game.example.test",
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
