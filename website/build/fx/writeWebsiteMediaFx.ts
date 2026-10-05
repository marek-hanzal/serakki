import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { ResourceProcessingConcurrency } from "~/game-config-resource/constant/ResourceProcessingConcurrency";
import { prepareCachedVisualResourceFx } from "~/game-config-resource/fx/prepareCachedVisualResourceFx";
import type { WebsiteImagesSchema } from "../../src/playground/schema/WebsiteImagesSchema";
import { siteIdentity } from "../../src/site-head/config/siteIdentity";

export namespace writeWebsiteMediaFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<
			ResourceDescriptorSchema.Type & {
				readonly title: string;
			}
		>;
		readonly publicRoot: string;
		readonly images: WebsiteImagesSchema.Type;
		readonly cache: prepareCachedVisualResourceFx.Cache;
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
	const publishedResources = yield* Effect.forEach(
		sourceResources,
		(resource) =>
			Effect.gen(function* () {
				const extension =
					resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif";
				const url =
					resource.type === "image"
						? readWebsiteImageUrlFn(resource.uid, resource.title)
						: `/media/playground/${resource.uid}.${extension}`;
				const target = join(publicRoot, url.slice(1));
				let written: prepareCachedVisualResourceFx.Output | undefined;
				if (resource.type === "artwork" || resource.type === "image") {
					written = yield* writeCompressedImageFx({
						source: resource.path,
						target,
						width:
							resource.type === "artwork"
								? ArtworkLimits.packedMaxDimension
								: undefined,
						cache,
					});
					if (written.cacheHit) hits += 1;
					else misses += 1;
				} else {
					yield* Effect.tryPromise({
						try: () => copyFile(resource.path, target),
						catch: (cause) => cause,
					});
					copies += 1;
				}
				const published = yield* publishWebsiteMediaFileFx({
					publicRoot,
					url,
					written,
				});
				return {
					uid: resource.uid,
					type: resource.type,
					title: resource.title,
					...published,
				};
			}).pipe(
				// Keep accepted native writes joined when a sibling fails or preparation is interrupted.
				Effect.uninterruptible,
			),
		{
			concurrency: ResourceProcessingConcurrency,
		},
	);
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
				.resize(1200, 630, {
					fit: "contain",
					background: "#181221",
				})
				.flatten({
					background: "#181221",
				})
				.jpeg({
					quality: 86,
				})
				.toFile(join(publicRoot, siteIdentity.miniImagePath.slice(1)));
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
	return publishedResources;
});

/** URL identity follows exact delivered bytes, including same-size recipe changes. */
const publishWebsiteMediaFileFx = Effect.fn("writeWebsiteMediaFx.publishWebsiteMediaFileFx")(
	({
		publicRoot,
		url,
		written,
	}: {
		readonly publicRoot: string;
		readonly url: string;
		readonly written?: prepareCachedVisualResourceFx.Output;
	}) =>
		Effect.tryPromise({
			try: async () => {
				const path = join(publicRoot, url.slice(1));
				let identity: Pick<prepareCachedVisualResourceFx.Output, "bytes" | "contentHash">;
				if (written === undefined) {
					const body = await readFile(path);
					identity = {
						bytes: body.byteLength,
						contentHash: createHash("sha256").update(body).digest("hex"),
					};
				} else identity = written;
				const extension = extname(url);
				const publishedUrl = `${url.slice(0, -extension.length)}.${identity.contentHash}${extension}`;
				await rename(path, join(publicRoot, publishedUrl.slice(1)));
				return {
					url: publishedUrl,
					version: identity.contentHash,
					size: identity.bytes,
				};
			},
			catch: (cause) => cause,
		}),
);

/** Authored titles label staging paths; publication appends the exact file digest. */
const readWebsiteImageUrlFn = (uid: string, title: string): string => {
	const name =
		title
			.normalize("NFKD")
			.replace(/[\u0300-\u036f]/g, "")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "") || "image";
	return `/media/playground/${name}-${encodeURIComponent(uid)}.avif`;
};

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
		readonly cache: prepareCachedVisualResourceFx.Cache;
	}) =>
		Effect.gen(function* () {
			const recipe = {
				width,
				quality: 60,
				effort: 4,
				chromaSubsampling: "4:4:4",
			} as const;
			const prepared = yield* prepareCachedVisualResourceFx({
				source,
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
			yield* Effect.tryPromise({
				try: () =>
					writeFile(target, prepared.body, {
						flag: "wx",
					}),
				catch: (cause) => cause,
			});
			return prepared;
		}),
);
