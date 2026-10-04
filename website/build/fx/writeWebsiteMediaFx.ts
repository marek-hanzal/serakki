import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { resizeVisualResourceFileFx } from "~/game-config-resource/fx/resizeVisualResourceFileFx";
import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { writeCachedVisualResourceFx } from "~/game-config-resource/fx/writeCachedVisualResourceFx";
import { readWebsiteImageUrlFn } from "../../src/artwork/fn/readWebsiteImageUrlFn";
import { WebsiteBindingsSchema } from "../../src/playground/schema/WebsiteBindingsSchema";
import {
	websiteImageWidths,
	websiteMobileImageWidths,
} from "../../src/artwork/config/websiteImageWidths";
import { siteIdentity } from "../../src/site-head/config/siteIdentity";

export namespace writeWebsiteMediaFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceDescriptorSchema.Type>;
		readonly publicRoot: string;
		readonly images: WebsiteBindingsSchema.Type["images"];
		readonly cache: writeCachedVisualResourceFx.Cache;
	}
}

/** Publishes trusted project media; Board Artwork and page illustrations resize directly from source. */
export const writeWebsiteMediaFx = Effect.fn("writeWebsiteMediaFx")(function* ({
	config,
	resources: sourceResources,
	publicRoot,
	images,
	cache,
}: writeWebsiteMediaFx.Props) {
	const resources = new Map(
		sourceResources.map((resource) => [
			resource.uid,
			resource,
		]),
	);
	const mediaRoot = join(publicRoot, "media");
	yield* Effect.tryPromise({
		try: () =>
			mkdir(join(mediaRoot, "playground"), {
				recursive: true,
			}),
		catch: (cause) => cause,
	});
	let hits = 0;
	let misses = 0;
	let copies = 0;
	for (const resource of sourceResources) {
		const extension = resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif";
		const target = join(mediaRoot, "playground", `${resource.uid}.${extension}`);
		if (resource.type === "artwork") {
			const result = yield* resizeVisualResourceFileFx({
				source: resource.path,
				target,
				width: ArtworkLimits.packedMaxDimension,
				cache,
			});
			if (result.copied) copies += 1;
			else if (result.cacheHit) hits += 1;
			else misses += 1;
		} else {
			yield* Effect.tryPromise({
				try: () => copyFile(resource.path, target),
				catch: (cause) => cause,
			});
			copies += 1;
		}
	}
	const published = new Set<string>();
	for (const role of WebsiteBindingsSchema.shape.images.keyType.options) {
		const imageUid = images[role];
		const renditionWidth = websiteImageWidths[role];
		const resource = resources.get(imageUid);
		if (resource?.type !== "image")
			return yield* Effect.fail(new Error(`Website needs Image ${imageUid}.`));
		for (const width of [
			renditionWidth,
			...websiteMobileImageWidths.map((width) => Math.min(renditionWidth, width)),
		]) {
			const url = readWebsiteImageUrlFn(imageUid, width);
			if (published.has(url)) continue;
			published.add(url);
			const target = join(publicRoot, url.slice(1));
			yield* Effect.tryPromise({
				try: () =>
					mkdir(dirname(target), {
						recursive: true,
					}),
				catch: (cause) => cause,
			});
			const result = yield* resizeVisualResourceFileFx({
				source: resource.path,
				target,
				width,
				cache,
			});
			if (result.copied) copies += 1;
			else if (result.cacheHit) hits += 1;
			else misses += 1;
		}
	}
	yield* Effect.log(
		`Website media: ${hits} cache hits, ${misses} encoded, ${copies} original copies.`,
	);
	yield* Effect.tryPromise({
		try: async () => {
			const hero = resources.get(images["world-unicorn"]);
			const icon = resources.get(config.resources.icon ?? "");
			if (hero === undefined || icon === undefined)
				throw new Error("Website requires its Unicorn Image and Icon role.");
			await sharp(hero.path)
				.resize(siteIdentity.socialImageWidth, siteIdentity.socialImageHeight, {
					fit: "contain",
					background: "#181221",
				})
				.flatten({
					background: "#181221",
				})
				.jpeg({
					quality: 86,
				})
				.toFile(join(mediaRoot, "hero-social.jpg"));
			for (const size of [
				16,
				32,
				180,
				192,
				512,
			]) {
				await sharp(icon.path)
					.resize(size, size)
					.png()
					.toFile(join(mediaRoot, `icon-${size}.png`));
			}
			const png = await sharp(icon.path).resize(32, 32).png().toBuffer();
			const header = Buffer.alloc(22);
			header.writeUInt16LE(1, 2);
			header.writeUInt16LE(1, 4);
			header[6] = 32;
			header[7] = 32;
			header.writeUInt16LE(1, 10);
			header.writeUInt16LE(32, 12);
			header.writeUInt32LE(png.length, 14);
			header.writeUInt32LE(22, 18);
			await writeFile(
				join(mediaRoot, "favicon.ico"),
				Buffer.concat([
					header,
					png,
				]),
			);
		},
		catch: (cause) => cause,
	});
});
