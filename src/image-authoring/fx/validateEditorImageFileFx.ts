import { Effect } from "effect";

import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

/** Admits a native-aspect visual draft before it reaches the project repository. */
export const validateEditorImageFileFx = Effect.fn("validateEditorImageFileFx")(function* (
	file: File,
	resourceUid: string,
) {
	if (!/\.(?:png|webp|avif)$/i.test(file.name) || file.size > VisualResourceLimits.maxBytes)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-image",
				message: `Image ${file.name} must be a PNG, WebP or AVIF no larger than ${VisualResourceLimits.maxBytes} bytes.`,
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
		if (!hasSupportedVisualDimensionsFn(bitmap))
			return yield* Effect.fail(
				new ProjectOperationError({
					reason: "invalid-image",
					message: `Image ${resourceUid} exceeds the supported visual dimensions.`,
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
