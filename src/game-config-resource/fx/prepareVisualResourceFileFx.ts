import { stat } from "node:fs/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";
import { validateAvifResourceFileFx } from "~/game-config-resource/fx/validateAvifResourceFileFx";

export namespace prepareVisualResourceFileFx {
	export interface Props {
		readonly source: string;
		readonly target: string;
		readonly uid: string;
		readonly type: "artwork" | "image";
	}
}

/** PNG/WebP are ingestion-only; admitted AVIF keeps its exact bytes without another encoding pass. */
export const prepareVisualResourceFileFx = Effect.fn("prepareVisualResourceFileFx")(function* ({
	source,
	target,
	uid,
	type,
}: prepareVisualResourceFileFx.Props) {
	const format = yield* Effect.tryPromise({
		try: async () => {
			const file = await stat(source);
			if (file.size > VisualResourceLimits.maxBytes)
				throw new Error(`Resource ${uid} exceeds the visual byte limit.`);
			const metadata = await sharp(source, {
				limitInputPixels: VisualResourceLimits.maxPixels,
			}).metadata();
			if (
				(metadata.format !== "png" &&
					metadata.format !== "webp" &&
					!(metadata.format === "heif" && metadata.compression === "av1")) ||
				metadata.depth !== "uchar" ||
				(metadata.pages ?? 1) !== 1 ||
				!hasSupportedVisualDimensionsFn(metadata)
			)
				throw new Error(
					`Resource ${uid} must be a bounded static 8-bit PNG, WebP or AVIF.`,
				);
			if (type === "artwork" && metadata.width !== metadata.height)
				throw new Error(`Artwork ${uid} must be square.`);
			return metadata.format;
		},
		catch: (cause) =>
			new Error(`Resource ${uid} could not be prepared.`, {
				cause,
			}),
	});
	if (format === "heif")
		return {
			path: source,
			size: yield* validateAvifResourceFileFx(source, uid),
		};
	yield* Effect.tryPromise({
		try: () =>
			sharp(source, {
				limitInputPixels: VisualResourceLimits.maxPixels,
			})
				.avif({
					lossless: true,
					chromaSubsampling: "4:4:4",
					bitdepth: 8,
					effort: 4,
				})
				.toFile(target),
		catch: (cause) =>
			new Error(`Resource ${uid} could not be converted to lossless AVIF.`, {
				cause,
			}),
	});
	return {
		path: target,
		size: yield* validateAvifResourceFileFx(target, uid),
	};
});
