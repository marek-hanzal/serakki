import { stat } from "node:fs/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { hasSupportedVisualDimensionsFn } from "~/game-config-resource/fn/hasSupportedVisualDimensionsFn";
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
	maxDimension = ArtworkLimits.maxDimension,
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
			new Error(`Artwork ${artworkId} is not available in project ${projectId}.`),
		);
	const bytes = yield* Effect.tryPromise({
		try: async () => {
			const source = await stat(location.path);
			if (source.size > VisualResourceLimits.maxBytes)
				throw new Error("Artwork source exceeds the AVIF byte limit.");
			const input = {
				limitInputPixels: VisualResourceLimits.maxPixels,
			};
			const metadata = await sharp(location.path, input).metadata();
			if (
				metadata.format !== "heif" ||
				metadata.compression !== "av1" ||
				metadata.depth !== "uchar" ||
				(metadata.pages ?? 1) !== 1 ||
				!hasSupportedVisualDimensionsFn(metadata) ||
				metadata.width !== metadata.height
			)
				throw new Error("Artwork source must decode as a supported square AVIF.");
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
