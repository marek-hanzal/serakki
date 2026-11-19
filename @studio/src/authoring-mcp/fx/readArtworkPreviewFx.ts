import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { readFile } from "node:fs/promises";
import { Effect } from "effect";

import { ArtworkLimits } from "~studio/game-config-resource/constant/ArtworkLimits";
import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

export namespace readArtworkPreviewFx {
	export interface Props {
		readonly repository: OwnedStudioProjectRepository;
		readonly projectId: string;
		readonly artworkId: number;
		/** Atlas cells can use 256 px without changing the Artwork read boundary. */
		readonly maxDimension?: number;
		readonly output?: "png" | "rgba";
	}

	export interface Result {
		readonly bytes: Buffer;
		readonly width: number;
		readonly height: number;
	}
}

/** Reads one registered Artwork source as a bounded PNG or straight RGBA pixels. */
export const readArtworkPreviewFx = Effect.fn("readArtworkPreviewFx")(function* ({
	repository,
	projectId,
	artworkId,
	maxDimension = ArtworkLimits.maxDimension,
	output = "png",
}: readArtworkPreviewFx.Props) {
	if (
		!Number.isSafeInteger(maxDimension) ||
		maxDimension < 1 ||
		maxDimension > ArtworkLimits.maxDimension
	)
		return yield* Effect.fail(new Error("Artwork preview size is invalid."));
	const location = yield* repository.readResourceLocationFx({
		projectId,
		resourceUid: artworkId,
	});
	if (location?.type !== "artwork")
		return yield* Effect.fail(
			new Error(
				`Artwork ${readSingleLineValueFn(artworkId)} is not available in project ${readSingleLineValueFn(projectId)}.`,
			),
		);
	const source = yield* Effect.tryPromise({
		try: () => readFile(location.path),
		catch: (cause) =>
			new Error(
				`Artwork ${readSingleLineValueFn(artworkId)} preview could not be rendered.`,
				{
					cause,
				},
			),
	});
	const processing = yield* ImageProcessing;
	const preview = yield* processing
		.processFx({
			bytes: source,
			format: "avif",
			output,
			width: maxDimension,
			height: maxDimension,
			fit: "inside",
		})
		.pipe(
			Effect.mapError(
				(cause) =>
					new Error(
						`Artwork ${readSingleLineValueFn(artworkId)} preview could not be rendered.`,
						{
							cause,
						},
					),
			),
		);
	const current = yield* repository.readResourceLocationFx({
		projectId,
		resourceUid: artworkId,
	});
	if (current?.type !== "artwork" || current.version !== location.version)
		return yield* Effect.fail(
			new Error(
				`Artwork ${readSingleLineValueFn(artworkId)} changed during preview rendering.`,
			),
		);
	return {
		bytes: Buffer.from(preview.bytes),
		width: preview.width,
		height: preview.height,
	} satisfies readArtworkPreviewFx.Result;
}, withNodeImageProcessingFx);
