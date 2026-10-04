import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { writeCachedVisualResourceFx } from "~/game-config-resource/fx/writeCachedVisualResourceFx";
import { readResourceMetadataFx } from "~/game-config-resource/fx/readResourceMetadataFx";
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

/** Web delivery compresses trusted visuals directly from source; authored resources stay unchanged. */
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
	const imageTitles = new Map<string, string>();
	for (const resource of sourceResources) {
		const extension = resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif";
		const target = join(mediaRoot, "playground", `${resource.uid}.${extension}`);
		if (resource.type === "artwork" || resource.type === "image") {
			if (resource.type === "image") {
				const metadata = yield* readResourceMetadataFx(
					join(dirname(resource.path), `${resource.uid}.json`),
				);
				imageTitles.set(resource.uid, metadata.title);
			}
			const result = yield* writeCompressedImageFx({
				source: resource.path,
				target,
				width: resource.type === "artwork" ? ArtworkLimits.packedMaxDimension : undefined,
				cache,
			});
			if (result.cacheHit) hits += 1;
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
			const url = readWebsiteImageUrlFn(imageUid, width, imageTitles.get(imageUid) ?? role);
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
			const result = yield* writeCompressedImageFx({
				source: resource.path,
				target,
				width,
				cache,
			});
			if (result.cacheHit) hits += 1;
			else misses += 1;
		}
	}
	yield* Effect.log(
		`Website media: ${hits} cache hits, ${misses} encoded, ${copies} original copies.`,
	);
	yield* Effect.tryPromise({
		try: async () => {
			const socialArtwork = resources.get(images["world-unicorn"]);
			const icon = resources.get(config.resources.icon ?? "");
			if (socialArtwork === undefined || icon === undefined)
				throw new Error("Website requires its Unicorn Image and Icon role.");
			await sharp(socialArtwork.path)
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
				.toFile(join(publicRoot, siteIdentity.socialImagePath.slice(1)));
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

const writeCompressedImageFx = Effect.fn("writeWebsiteMediaFx.writeCompressedImageFx")(
	({
		source,
		target,
		width,
		cache,
	}: {
		readonly source: string;
		readonly target: string;
		readonly width: number | undefined;
		readonly cache: writeCachedVisualResourceFx.Cache;
	}) => {
		const recipe = {
			width,
			quality: 70,
			effort: 6,
			chromaSubsampling: "4:4:4",
		} as const;
		return writeCachedVisualResourceFx({
			source,
			target,
			cache,
			recipe,
			encodeFn: (input) => {
				const image = sharp(input);
				if (width !== undefined)
					image.resize({
						width,
						withoutEnlargement: true,
					});
				return image
					.avif({
						quality: recipe.quality,
						effort: recipe.effort,
						chromaSubsampling: recipe.chromaSubsampling,
					})
					.toBuffer();
			},
		});
	},
);
