import { readFile } from "node:fs/promises";
import { Effect } from "effect";

import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";

/** Produces a bounded catalog preview without transporting the authored resource body. */
export const createVisualThumbnailFx = Effect.fn("createVisualThumbnailFx")(function* (
	source: Uint8Array | string,
) {
	const bytes =
		typeof source === "string"
			? yield* Effect.tryPromise({
					try: (signal) =>
						readFile(source, {
							signal,
						}),
					catch: (cause) => cause,
				})
			: source;
	const processing = yield* ImageProcessing;
	const thumbnail = yield* processing.processFx({
		bytes,
		format: "avif",
		output: "png",
		width: 256,
		height: 256,
		fit: "inside",
	});
	return `data:image/png;base64,${Buffer.from(thumbnail.bytes).toString("base64")}`;
}, withNodeImageProcessingFx);
