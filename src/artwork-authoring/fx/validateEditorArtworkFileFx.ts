import { Effect } from "effect";

import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

export type EditorArtworkFileInput = File;

/** Admits one browser file as a bounded visual input. */
export const validateEditorArtworkFileFx = Effect.fn("validateEditorArtworkFileFx")(function* (
	inputFile: EditorArtworkFileInput,
	resourceUid: string,
) {
	if (
		!/\.(?:png|webp)$/i.test(inputFile.name) ||
		inputFile.size > VisualResourceLimits.maxBytes
	) {
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-artwork",
				message: `Artwork ${inputFile.name} must be a PNG or WebP no larger than ${VisualResourceLimits.maxBytes} bytes.`,
			}),
		);
	}
	const bitmap = yield* Effect.tryPromise({
		try: () => createImageBitmap(inputFile),
		catch: (cause) =>
			new ProjectOperationError({
				reason: "invalid-artwork",
				message: `Artwork ${resourceUid} could not be read.`,
				cause,
			}),
	});
	try {
		if (!hasSupportedVisualDimensionsFn(bitmap) || bitmap.width !== bitmap.height)
			return yield* Effect.fail(
				new ProjectOperationError({
					reason: "invalid-artwork",
					message: `Artwork ${resourceUid} must be a square PNG or WebP within the supported dimensions.`,
				}),
			);
	} finally {
		bitmap.close();
	}
	return {
		uid: resourceUid,
		type: "artwork",
		size: inputFile.size,
	} as const;
});
