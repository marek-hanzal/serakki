import { createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { ArtworkPngLimits } from "~/game-config-resource/constant/ArtworkPngLimits";
import { PngResourceLimits } from "~/game-config-resource/constant/PngResourceLimits";
import { validatePngResourceFileFx } from "~/game-config-resource/fx/validatePngResourceFileFx";
import { hasSupportedPngDimensionsFn } from "~/game-config-resource/fn/hasSupportedPngDimensionsFn";

/** Streams one square Artwork PNG into a bounded normalized RGBA file. */
export const normalizeArtworkPngFileFx = Effect.fn("normalizeArtworkPngFileFx")(
	(source: string, target: string, resourceUid: string) =>
		Effect.gen(function* () {
			const sourceInfo = yield* Effect.tryPromise({
				try: () => stat(source),
				catch: (cause) => cause,
			});
			if (sourceInfo.size > PngResourceLimits.maxBytes)
				return yield* Effect.fail(
					new Error(`Artwork ${resourceUid} exceeds the PNG byte limit.`),
				);
			yield* Effect.tryPromise({
				try: async () => {
					const metadata = await sharp(source, {
						limitInputPixels: PngResourceLimits.maxPixels,
					}).metadata();
					if (
						metadata.format !== "png" ||
						!hasSupportedPngDimensionsFn(metadata) ||
						metadata.width !== metadata.height
					)
						throw new Error(
							`Artwork ${resourceUid} must decode as a square PNG image.`,
						);
					await pipeline(
						sharp(source, {
							limitInputPixels: PngResourceLimits.maxPixels,
						})
							.toColourspace("srgb")
							.ensureAlpha()
							.resize({
								width: ArtworkPngLimits.packedMaxDimension,
								height: ArtworkPngLimits.packedMaxDimension,
								fit: "inside",
								withoutEnlargement: true,
							})
							.png({
								adaptiveFiltering: true,
								compressionLevel: 9,
								palette: false,
							}),
						createWriteStream(target, {
							flags: "wx",
						}),
					);
					const output = await sharp(target).metadata();
					if (
						!hasSupportedPngDimensionsFn(output) ||
						output.width > ArtworkPngLimits.packedMaxDimension ||
						output.width !== output.height ||
						output.channels !== 4
					)
						throw new Error(
							`Artwork ${resourceUid} could not be normalized as bounded square RGBA.`,
						);
				},
				catch: (cause) =>
					new Error(`Artwork ${resourceUid} could not be normalized for the Serapack.`, {
						cause,
					}),
			});
			return yield* validatePngResourceFileFx(target, resourceUid);
		}),
);
