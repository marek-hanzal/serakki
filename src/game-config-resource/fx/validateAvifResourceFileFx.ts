import { stat } from "node:fs/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";

/** Validates one extracted AVIF without materializing its compressed body in JavaScript memory. */
export const validateAvifResourceFileFx = Effect.fn("validateAvifResourceFileFx")(
	(path: string, resourceUid: string) =>
		Effect.tryPromise({
			try: async () => {
				const file = await stat(path);
				if (file.size < 24 || file.size > VisualResourceLimits.maxBytes)
					throw new Error(`Resource ${resourceUid} must be a valid bounded AVIF image.`);
				const metadata = await sharp(path, {
					limitInputPixels: VisualResourceLimits.maxPixels,
				}).metadata();
				const { format, height, width } = metadata;
				if (
					format !== "heif" ||
					metadata.compression !== "av1" ||
					metadata.depth !== "uchar" ||
					width === undefined ||
					height === undefined ||
					(metadata.pages ?? 1) !== 1
				)
					throw new Error(`Resource ${resourceUid} must decode as a valid AVIF image.`);
				if (!hasSupportedVisualDimensionsFn(metadata))
					throw new Error(
						`Resource ${resourceUid} exceeds the supported AVIF dimensions.`,
					);
				// Metadata alone does not decode pixels; stats forces pixel admission without returning a pixel buffer.
				await sharp(path, {
					limitInputPixels: VisualResourceLimits.maxPixels,
				}).stats();
				return Number(file.size);
			},
			catch: (cause) =>
				cause instanceof Error && cause.message.startsWith(`Resource ${resourceUid}`)
					? cause
					: new Error(`Resource ${resourceUid} must decode as a valid AVIF image.`, {
							cause,
						}),
		}),
);
