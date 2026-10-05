import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";

import sharp from "sharp";
import { extractSerapackFileFx } from "~/serapack-admission/fx/extractSerapackFileFx";
import { packDirectoryFx } from "~/serapack-artifact/fx/packDirectoryFx";
import {
	decodeTestSerapackEnvelopeFx,
	decodeTestSerapackPayloadFx,
} from "~test/serapack-support/fx/testSerapackCodecFx";
import {
	musicOgg,
	avif,
	writeGameProjectFixtureFx,
} from "./packDirectoryFx.test/gameProjectFixture";

describe("packDirectoryFx resource isolation", () => {
	it.effect(
		"packs and admits visual AVIF without rewriting sources or losing geometry and transparency",
		() =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const sourcePaths = [
					path.join(input, "artwork", "item-water.avif"),
					path.join(input, "image", "hero.avif"),
				];
				const sourceBytes = yield* Effect.forEach(sourcePaths, (source) =>
					fs.readFile(source),
				);
				const packed = yield* packDirectoryFx({
					input,
				});
				expect(yield* Effect.forEach(sourcePaths, (source) => fs.readFile(source))).toEqual(
					sourceBytes,
				);
				const extracted = yield* extractSerapackFileFx({
					serapackPath: packed.serapack,
					outputRoot: path.join(input, "extracted"),
				});
				for (const resource of extracted.resources) {
					if (resource.type === "artwork" || resource.type === "image") {
						const metadata = yield* Effect.promise(() =>
							sharp(resource.path).metadata(),
						);
						expect(metadata).toMatchObject({
							format: "heif",
							compression: "av1",
							width: 512,
							height: resource.type === "artwork" ? 512 : 128,
							hasAlpha: true,
						});
						const pixels = yield* Effect.promise(() =>
							sharp(resource.path).ensureAlpha().raw().toBuffer(),
						);
						const alphaValues = new Set<number>();
						for (let offset = 3; offset < pixels.byteLength; offset += 4)
							alphaValues.add(pixels[offset]);
						expect(
							[
								...alphaValues,
							].every((alpha) => alpha >= 127 && alpha <= 129),
						).toBe(true);
					}
				}
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("preserves the project icon reference and its standalone Artwork in a Serapack", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const gamePath = path.join(input, "game.json");
			const game = JSON.parse(yield* fs.readFileString(gamePath));
			game.resources.icon = "preview-art";
			yield* fs.writeFileString(gamePath, JSON.stringify(game));
			yield* fs.writeFile(path.join(input, "artwork", "preview-art.avif"), avif);
			yield* fs.writeFileString(
				path.join(input, "artwork", "preview-art.json"),
				JSON.stringify({
					title: "Preview",
				}),
			);
			const result = yield* packDirectoryFx({
				input,
			});
			const envelope = yield* decodeTestSerapackEnvelopeFx(
				yield* fs.readFile(result.serapack),
			);
			const payload = yield* decodeTestSerapackPayloadFx(envelope.payload);
			expect(payload.config.resources.icon).toBe("preview-art");
			expect(payload.resources.find(({ uid }) => uid === "preview-art")).toMatchObject({
				type: "artwork",
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("packages item-requested music outside the global playlist", () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const itemPath = path.join(input, "items", "water.json");
			const item = JSON.parse(yield* fs.readFileString(itemPath));
			yield* fs.writeFileString(
				itemPath,
				JSON.stringify({
					...item,
					item: {
						...item.item,
						music: "unused-theme",
					},
				}),
			);
			const result = yield* packDirectoryFx({
				input,
			});
			const envelope = yield* decodeTestSerapackEnvelopeFx(
				yield* fs.readFile(result.serapack),
			);
			const payload = yield* decodeTestSerapackPayloadFx(envelope.payload);
			expect(payload.resources.find(({ uid }) => uid === "unused-theme")?.bytes).toEqual(
				Uint8Array.from(musicOgg),
			);
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
