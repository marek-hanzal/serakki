import { Effect } from "effect";

import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import { ImageProcessing } from "~studio/image-processing/service/ImageProcessing";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { ArtworkAtlasInputSchema } from "../schema/ArtworkAtlasInputSchema";
import { readArtworkPreviewFx } from "./readArtworkPreviewFx";

const cellSize = 256;
const cellGap = 8;

const outline = [
	215,
	101,
	162,
] as const;

export namespace readArtworkAtlasFx {
	export interface Props {
		readonly repository: OwnedStudioProjectRepository;
		readonly projectId: string;
		readonly artworks: ArtworkAtlasInputSchema.Type["artworks"];
	}

	export interface Result {
		readonly bytes: Buffer;
		readonly columns: number;
		readonly rows: number;
	}
}

/** Renders registered Artwork previews in input order on a genuinely transparent canvas. */
export const readArtworkAtlasFx = Effect.fn("readArtworkAtlasFx")(function* ({
	repository,
	projectId,
	artworks,
}: readArtworkAtlasFx.Props) {
	const input = yield* Effect.try({
		try: () =>
			ArtworkAtlasInputSchema.parse({
				artworks,
			}),
		catch: (cause) => cause,
	});
	const columns = Math.min(3, input.artworks.length);
	const rows = Math.ceil(input.artworks.length / columns);
	const width = columns * cellSize + (columns - 1) * cellGap;
	const height = rows * cellSize + (rows - 1) * cellGap;
	const pixels = new Uint8Array(width * height * 4);
	for (const [index, artwork] of input.artworks.entries()) {
		const preview = yield* readArtworkPreviewFx({
			repository,
			projectId,
			artworkId: artwork.artworkId,
			maxDimension: cellSize,
			output: "rgba",
		});
		const cellLeft = (index % columns) * (cellSize + cellGap);
		const cellTop = Math.floor(index / columns) * (cellSize + cellGap);
		const left = cellLeft + Math.floor((cellSize - preview.width) / 2);
		const top = cellTop + Math.floor((cellSize - preview.height) / 2);
		for (let row = 0; row < preview.height; row += 1) {
			const start = row * preview.width * 4;
			pixels.set(
				preview.bytes.subarray(start, start + preview.width * 4),
				((top + row) * width + left) * 4,
			);
		}
		for (let y = 0; y < cellSize; y += 1) {
			for (let x = 0; x < cellSize; x += 1) {
				if (x >= 2 && x < cellSize - 2 && y >= 2 && y < cellSize - 2) continue;
				const offset = ((cellTop + y) * width + cellLeft + x) * 4;
				// Composite the 80% outline over straight RGBA, including full-cell Artwork.
				const retainedAlpha = pixels[offset + 3]! * 0.2;
				const alpha = 204 + retainedAlpha;
				for (let channel = 0; channel < 3; channel += 1)
					pixels[offset + channel] = Math.round(
						(outline[channel]! * 204 + pixels[offset + channel]! * retainedAlpha) /
							alpha,
					);
				pixels[offset + 3] = Math.round(alpha);
			}
		}
	}
	const processing = yield* ImageProcessing;
	const image = yield* processing.processFx({
		bytes: pixels,
		format: "rgba",
		inputWidth: width,
		inputHeight: height,
		output: "png",
	});
	return {
		bytes: Buffer.from(image.bytes),
		columns,
		rows,
	} satisfies readArtworkAtlasFx.Result;
}, withNodeImageProcessingFx);
