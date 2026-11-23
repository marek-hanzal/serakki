import { Effect } from "effect";

import { ArtworkLimits } from "~studio/game-config-resource/constant/ArtworkLimits";
import { readAvifSizeFn } from "~studio/game-config-resource/fn/readAvifSizeFn";
import { ImageProcessing } from "~studio/image-processing/service/ImageProcessing";

/**
 * Pack preparation always starts from the full source; general Images retain their bytes.
 * Only oversized Artwork is re-encoded; the result never depends on the existing pack or output size.
 * A header-stated fitting size settles Artwork before any processing request starts workers.
 */
export const optimizeVisualResourceFx = Effect.fn("optimizeVisualResourceFx")(function* ({
	bytes,
	type,
}: {
	readonly bytes: Uint8Array;
	readonly type: "artwork" | "image";
}) {
	if (type === "image") return bytes;
	const width = readAvifSizeFn(bytes)?.width;
	if (width !== undefined && width <= ArtworkLimits.packedMaxDimension) return bytes;
	const processing = yield* ImageProcessing;
	const pixels = yield* processing.processFx({
		bytes,
		format: "avif",
		output: "rgba",
	});
	if (pixels.width <= ArtworkLimits.packedMaxDimension) return bytes;
	return (yield* processing.processFx({
		bytes: pixels.bytes,
		format: "rgba",
		inputWidth: pixels.width,
		inputHeight: pixels.height,
		output: "avif",
		width: ArtworkLimits.packedMaxDimension,
	})).bytes;
});
