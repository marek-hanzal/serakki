import { createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";
import { validateAvifResourceFileFx } from "~/game-config-resource/fx/validateAvifResourceFileFx";

/** Packs visual resources as AVIF; only square Artwork is resized, never enlarged. */
export const normalizeVisualResourceFileFx = Effect.fn("normalizeVisualResourceFileFx")(
	(source: string, target: string, resourceUid: string, type: "artwork" | "image") =>
		Effect.tryPromise({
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
				const encoder = sharp(source, {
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
				await pipeline(
					encoder.avif({
						quality: 60,
						chromaSubsampling: "4:4:4",
						bitdepth: 8,
						effort: 4,
					}),
					createWriteStream(target, {
						flags: "wx",
					}),
				);
			},
			catch: (cause) =>
				new Error(`Resource ${resourceUid} could not be normalized for the Serapack.`, {
					cause,
				}),
		}).pipe(Effect.andThen(() => validateAvifResourceFileFx(target, resourceUid))),
);
