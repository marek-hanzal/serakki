import { Effect } from "effect";

import { PngResourceLimits } from "~/game-config-resource/constant/PngResourceLimits";
import { hasSupportedPngDimensionsFn } from "~/game-config-resource/fn/hasSupportedPngDimensionsFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

/** Admits a native-aspect PNG draft before it reaches the project repository. */
export const validateEditorImageFileFx = Effect.fn("validateEditorImageFileFx")(function* (
	file: File,
	resourceUid: string,
) {
	if (!file.name.toLowerCase().endsWith(".png") || file.size > PngResourceLimits.maxBytes)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-image",
				message: `Image ${file.name} must be a PNG no larger than ${PngResourceLimits.maxBytes} bytes.`,
			}),
		);
	const bitmap = yield* Effect.tryPromise({
		try: () => createImageBitmap(file),
		catch: (cause) =>
			new ProjectOperationError({
				reason: "invalid-image",
				message: `Image ${resourceUid} could not be read.`,
				cause,
			}),
	});
	try {
		if (!hasSupportedPngDimensionsFn(bitmap))
			return yield* Effect.fail(
				new ProjectOperationError({
					reason: "invalid-image",
					message: `Image ${resourceUid} exceeds the supported PNG dimensions.`,
				}),
			);
	} finally {
		bitmap.close();
	}
	return {
		uid: resourceUid,
		type: "image",
		size: file.size,
	} as const;
});
