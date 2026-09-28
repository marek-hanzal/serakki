import { stat } from "node:fs/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { ArtworkPngLimits } from "~/game-config-resource/constant/ArtworkPngLimits";
import { PngResourceLimits } from "~/game-config-resource/constant/PngResourceLimits";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";

export namespace readArtworkPreviewFx {
	export interface Props {
		readonly repository: OwnedEditorProjectRepository;
		readonly projectId: string;
		readonly artworkId: string;
		/** Atlas cells can use 256 px without changing the Artwork read boundary. */
		readonly maxDimension?: number;
	}

	export interface Result {
		readonly bytes: Buffer;
	}
}

/** Reads one registered Artwork source and renders a bounded transparent PNG. */
export const readArtworkPreviewFx = Effect.fn("readArtworkPreviewFx")(function* ({
	repository,
	projectId,
	artworkId,
	maxDimension = ArtworkPngLimits.maxDimension,
}: readArtworkPreviewFx.Props) {
	if (
		!Number.isSafeInteger(maxDimension) ||
		maxDimension < 1 ||
		maxDimension > ArtworkPngLimits.maxDimension
	)
		return yield* Effect.fail(new Error("Artwork preview size is invalid."));
	const location = yield* repository.readResourceLocationFx({
		projectId,
		resourceUid: artworkId,
	});
	if (location?.type !== "artwork")
		return yield* Effect.fail(
			new Error(`Artwork ${artworkId} is not available in project ${projectId}.`),
		);
	const bytes = yield* Effect.tryPromise({
		try: async () => {
			const source = await stat(location.path);
			if (source.size > PngResourceLimits.maxBytes)
				throw new Error("Artwork source exceeds the PNG byte limit.");
			const input = {
				limitInputPixels: PngResourceLimits.maxPixels,
			};
			const metadata = await sharp(location.path, input).metadata();
			if (
				metadata.format !== "png" ||
				metadata.width === undefined ||
				metadata.height === undefined ||
				metadata.width < 1 ||
				metadata.width !== metadata.height ||
				metadata.width > PngResourceLimits.maxDimension ||
				metadata.width * metadata.height > PngResourceLimits.maxPixels
			)
				throw new Error("Artwork source must decode as a supported square PNG.");
			return sharp(location.path, input)
				.toColourspace("srgb")
				.ensureAlpha()
				.resize({
					width: maxDimension,
					height: maxDimension,
					fit: "inside",
					withoutEnlargement: true,
				})
				.png({
					adaptiveFiltering: true,
					compressionLevel: 9,
					palette: false,
				})
				.toBuffer();
		},
		catch: (cause) =>
			new Error(`Artwork ${artworkId} preview could not be rendered.`, {
				cause,
			}),
	});
	const current = yield* repository.readResourceLocationFx({
		projectId,
		resourceUid: artworkId,
	});
	if (current?.type !== "artwork" || current.version !== location.version)
		return yield* Effect.fail(
			new Error(`Artwork ${artworkId} changed during preview rendering.`),
		);
	return {
		bytes,
	} satisfies readArtworkPreviewFx.Result;
});
