import { Effect } from "effect";
import sharp from "sharp";

import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { ArtworkAtlasInputSchema } from "../schema/ArtworkAtlasInputSchema";
import { readArtworkPreviewFx } from "./readArtworkPreviewFx";

const cellSize = 256;
const cellGap = 8;

const escapeXmlFn = (value: string) =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;")
		.replace(/[\u0000-\u001f\u007f]/gu, "\ufffd");

export namespace readArtworkAtlasFx {
	export interface Props {
		readonly repository: OwnedEditorProjectRepository;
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
	const layers: Array<{
		input: Buffer;
		left: number;
		top: number;
	}> = [];
	for (const [index, artwork] of input.artworks.entries()) {
		const preview = yield* readArtworkPreviewFx({
			repository,
			projectId,
			artworkId: artwork.artworkId,
			maxDimension: cellSize,
		});
		const metadata = yield* Effect.tryPromise({
			try: () => sharp(preview.bytes).metadata(),
			catch: (cause) => cause,
		});
		layers.push({
			input: preview.bytes,
			left:
				(index % columns) * (cellSize + cellGap) +
				Math.floor((cellSize - metadata.width!) / 2),
			top:
				Math.floor(index / columns) * (cellSize + cellGap) +
				Math.floor((cellSize - metadata.height!) / 2),
		});
	}
	const outlines = input.artworks
		.map((artwork, index) => {
			const x = (index % columns) * (cellSize + cellGap);
			const y = Math.floor(index / columns) * (cellSize + cellGap);
			const outline = `<rect x="${x + 1}" y="${y + 1}" width="${cellSize - 2}" height="${cellSize - 2}" fill="none" stroke="#d765a2" stroke-opacity="0.8" stroke-width="2"/>`;
			if (!artwork.showArtworkId) return outline;
			const label = escapeXmlFn(artwork.artworkId);
			const naturalWidth = artwork.artworkId.length * 8;
			const fittedWidth = Math.min(naturalWidth, cellSize - 16);
			return `${outline}<rect x="${x + 2}" y="${y + cellSize - 29}" width="${cellSize - 4}" height="27" fill="#16101f" fill-opacity="0.85"/><text x="${x + 8}" y="${y + cellSize - 10}" fill="#ffffff" font-family="monospace" font-size="13" textLength="${fittedWidth}" lengthAdjust="spacingAndGlyphs">${label}</text>`;
		})
		.join("");
	const overlay = Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${outlines}</svg>`,
	);
	const bytes = yield* Effect.tryPromise({
		try: () =>
			sharp({
				create: {
					width,
					height,
					channels: 4,
					background: {
						r: 0,
						g: 0,
						b: 0,
						alpha: 0,
					},
				},
			})
				.composite([
					...layers,
					{
						input: overlay,
						left: 0,
						top: 0,
					},
				])
				.png({
					palette: false,
					compressionLevel: 9,
				})
				.toBuffer(),
		catch: (cause) =>
			new Error("Artwork atlas could not be rendered.", {
				cause,
			}),
	});
	return {
		bytes,
		columns,
		rows,
	} satisfies readArtworkAtlasFx.Result;
});
