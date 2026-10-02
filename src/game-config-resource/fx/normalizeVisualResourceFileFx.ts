import { createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";
import { validateWebpResourceFileFx } from "~/game-config-resource/fx/validateWebpResourceFileFx";

/** Packs visual resources as WebP; only square Artwork is resized, never enlarged. */
export const normalizeVisualResourceFileFx = Effect.fn("normalizeVisualResourceFileFx")(
	(source: string, target: string, resourceUid: string, type: "artwork" | "image") =>
		Effect.tryPromise({
			try: async () => {
				const sourceInfo = await stat(source);
				if (sourceInfo.size > VisualResourceLimits.maxBytes)
					throw new Error(`Resource ${resourceUid} exceeds the WebP byte limit.`);
				const metadata = await sharp(source, {
					limitInputPixels: VisualResourceLimits.maxPixels,
				}).metadata();
				if (
					metadata.format !== "webp" ||
					!hasSupportedVisualDimensionsFn(metadata) ||
					(metadata.pages ?? 1) !== 1
				)
					throw new Error(
						`Resource ${resourceUid} must be a supported static WebP image.`,
					);
				if (type === "artwork" && metadata.width !== metadata.height)
					throw new Error(`Artwork ${resourceUid} must be a square WebP image.`);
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
					encoder.webp({
						quality: 86,
						alphaQuality: 100,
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
		}).pipe(Effect.andThen(() => validateWebpResourceFileFx(target, resourceUid))),
);
