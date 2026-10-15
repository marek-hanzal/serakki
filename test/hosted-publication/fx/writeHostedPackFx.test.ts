import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";
import sharp from "sharp";
import { afterEach, vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeHostedPackFx } from "~/hosted-publication/fx/writeHostedPackFx";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

const copyControl = vi.hoisted(() => {
	const control: {
		beforeCopyFn?: (source: string) => Promise<void>;
	} = {};
	return control;
});

vi.mock("node:fs/promises", async (importOriginalFn) => {
	const native = await importOriginalFn<typeof import("node:fs/promises")>();
	const copyFileFn: typeof native.copyFile = async (source, target, mode) => {
		await copyControl.beforeCopyFn?.(source.toString());
		return native.copyFile(source, target, mode);
	};
	return {
		...native,
		copyFile: copyFileFn,
	};
});

afterEach(() => {
	copyControl.beforeCopyFn = undefined;
});

const config = GameConfigSchema.parse({
	meta: {
		id: "visual",
		title: "Visual",
		runtime: "mini",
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

describe("common hosted pack delivery", () => {
	it.effect(
		"names raw media after the copied snapshot when source bytes change during publication",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameDirectoryFx(path.join(root, "source"), config);
				const directory = yield* readGameDirectoryFx({
					input,
				});
				const resource = directory.resources[0];
				if (resource === undefined) throw new Error("Expected source resource.");
				copyControl.beforeCopyFn = async (source) => {
					if (source === resource.path)
						await writeFile(source, "edited during publication");
				};
				const outputDirectory = path.join(root, "packs");
				const release = yield* writeHostedPackFx({
					directory,
					baseUrl: "https://pack.test",
					outputDirectory,
				});
				const published = release.pack.resources[0];
				if (published === undefined) throw new Error("Expected published resource.");
				const bytes = yield* fs.readFile(
					path.join(
						outputDirectory,
						decodeURIComponent(new URL(published.url).pathname.slice(1)),
					),
				);
				expect(Buffer.from(bytes).toString()).toBe("edited during publication");
				expect(published.version).toBe(createHash("sha256").update(bytes).digest("hex"));
				expect(published.size).toBe(bytes.byteLength);
				expect(yield* fs.readDirectory(outputDirectory)).toEqual([
					"public",
				]);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"preserves compressed game bytes and applies the site's explicit visual recipe through the same pack format",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				const input = yield* writeTestGameDirectoryFx(path.join(root, "source"), config);
				const pixels = Buffer.from(
					Array.from(
						{
							length: 64 * 32 * 3,
						},
						(_, index) => (index * 17 + Math.floor(index / 37)) % 256,
					),
				);
				const original = yield* Effect.tryPromise(() =>
					sharp(pixels, {
						raw: {
							width: 64,
							height: 32,
							channels: 3,
						},
					})
						.avif({
							lossless: true,
						})
						.toBuffer(),
				);
				yield* fs.writeFile(path.join(input, "image", "hero.avif"), original);
				const directory = yield* readGameDirectoryFx({
					input,
				});
				const props = {
					directory,
					baseUrl: "http://localhost:4173/__packs",
					outputDirectory: path.join(root, "packs"),
					visualCache: {
						directory: path.join(root, "cache"),
					},
				};
				const game = yield* writeHostedPackFx(props);
				expect(game.pack.resources[0]?.version).toBe(
					createHash("sha256").update(original).digest("hex"),
				);
				const site = yield* writeHostedPackFx({
					...props,
					visualQuality: 60,
				});
				expect(site.pack.resources[0]?.version).not.toBe(game.pack.resources[0]?.version);
				const siteResource = site.pack.resources[0];
				if (siteResource === undefined) throw new Error("Expected published visual.");
				const bytes = yield* fs.readFile(
					path.join(
						props.outputDirectory,
						decodeURIComponent(
							new URL(siteResource.url).pathname.slice("/__packs/".length),
						),
					),
				);
				expect(siteResource.version).toBe(createHash("sha256").update(bytes).digest("hex"));
				expect(siteResource.size).toBe(bytes.byteLength);
				const metadata = yield* Effect.tryPromise(() => sharp(bytes).metadata());
				expect([
					metadata.width,
					metadata.height,
					metadata.format,
				]).toEqual([
					64,
					32,
					"heif",
				]);
				const repeat = yield* writeHostedPackFx({
					...props,
					visualQuality: 60,
				});
				expect(repeat).toEqual(site);
			}).pipe(Effect.provide(NodeServices.layer)),
	);
});
