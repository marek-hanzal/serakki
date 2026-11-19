import { Effect } from "effect";
import { ImageProcessingError } from "~studio/image-processing/error/ImageProcessingError";
import { ImageProcessing } from "~studio/image-processing/service/ImageProcessing";

/** Portable import admission; AVIF retains authored bytes, PNG/WebP become exact lossless AVIF. */
export const prepareVisualResourceFx = Effect.fn("prepareVisualResourceFx")(function* ({
	bytes,
	name,
	type,
	uid,
}: {
	readonly bytes: Uint8Array;
	readonly name: string;
	readonly type: "artwork" | "image";
	readonly uid: number;
}) {
	const format = name.split(".").at(-1)?.toLowerCase();
	if (format !== "png" && format !== "webp" && format !== "avif")
		return yield* Effect.fail(
			new ImageProcessingError({
				message: "Import PNG, WebP or AVIF images.",
			}),
		);
	if (format === "avif" && type === "image") return bytes;
	const processing = yield* ImageProcessing;
	const prepared = yield* processing.processFx({
		bytes,
		format,
		output: format === "avif" ? "rgba" : "avif",
	});
	if (type === "artwork" && prepared.width !== prepared.height)
		return yield* Effect.fail(
			new ImageProcessingError({
				message: `Artwork ${uid} must be square.`,
			}),
		);
	return format === "avif" ? bytes : prepared.bytes;
});
