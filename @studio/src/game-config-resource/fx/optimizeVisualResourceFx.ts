import { Effect } from "effect";

import { ArtworkLimits } from "~studio/game-config-resource/constant/ArtworkLimits";
import { ImageProcessing } from "~studio/image-processing/service/ImageProcessing";

/**
 * Pack preparation always starts from the full source; general Images retain their bytes.
 * Only oversized Artwork is re-encoded; the result never depends on the existing pack or output size.
 */
export const optimizeVisualResourceFx = Effect.fn("optimizeVisualResourceFx")(function* ({
	bytes,
	type,
}: {
	readonly bytes: Uint8Array;
	readonly type: "artwork" | "image";
}) {
	if (type === "image") return bytes;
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
