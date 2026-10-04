import { createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Effect } from "effect";
import sharp, { type AvifOptions } from "sharp";

import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";
import { validateAvifResourceFileFx } from "~/game-config-resource/fx/validateAvifResourceFileFx";
import { writeCachedVisualResourceFx } from "./writeCachedVisualResourceFx";

/** Packs visual resources as AVIF; only square Artwork is resized, never enlarged. */
export const normalizeVisualResourceFileFx = Effect.fn("normalizeVisualResourceFileFx")(
	(
		source: string,
		target: string,
		resourceUid: string,
		type: "artwork" | "image",
		cache?: writeCachedVisualResourceFx.Cache,
	) =>
		Effect.gen(function* () {
			yield* Effect.tryPromise({
				try: async () => {
					const sourceInfo = await stat(source);
					if (sourceInfo.size > VisualResourceLimits.maxBytes)
						throw new Error(`Resource ${resourceUid} exceeds the AVIF byte limit.`);
					const metadata = await sharp(source, {
						limitInputPixels: VisualResourceLimits.maxPixels,
					}).metadata();
					if (
						metadata.format !== "heif" ||
						metadata.compression !== "av1" ||
						metadata.depth !== "uchar" ||
						!hasSupportedVisualDimensionsFn(metadata) ||
						(metadata.pages ?? 1) !== 1
					)
						throw new Error(
							`Resource ${resourceUid} must be a supported static AVIF image.`,
						);
					if (type === "artwork" && metadata.width !== metadata.height)
						throw new Error(`Artwork ${resourceUid} must be a square AVIF image.`);
				},
				catch: (cause) => cause,
			});
			const options = {
				quality: 60,
				chromaSubsampling: "4:4:4",
				bitdepth: 8,
				effort: 4,
			} satisfies AvifOptions;
			const encodeFn = (input: string | Buffer) => {
				const encoder = sharp(input, {
					limitInputPixels: VisualResourceLimits.maxPixels,
				})
					.toColourspace("srgb")
					.ensureAlpha();
				if (type === "artwork")
					encoder.resize({
						width: ArtworkLimits.packedMaxDimension,
						height: ArtworkLimits.packedMaxDimension,
						fit: "inside",
						withoutEnlargement: true,
					});
				return encoder.avif(options);
			};
			const { cacheHit } =
				cache !== undefined
					? yield* writeCachedVisualResourceFx({
							source,
							target,
							cache,
							recipe: {
								type,
								packedMaxDimension: ArtworkLimits.packedMaxDimension,
								options,
							},
							encodeFn: (input) => encodeFn(input).toBuffer(),
						})
					: yield* Effect.tryPromise({
							try: async () => {
								await pipeline(
									encodeFn(source),
									createWriteStream(target, {
										flags: "wx",
									}),
								);
								return {
									cacheHit: false,
								};
							},
							catch: (cause) => cause,
						});
			const bytes = yield* validateAvifResourceFileFx(target, resourceUid);
			return {
				bytes,
				cacheHit,
			};
		}).pipe(
			Effect.mapError(
				(cause) =>
					new Error(`Resource ${resourceUid} could not be normalized for the Serapack.`, {
						cause,
					}),
			),
		),
);
