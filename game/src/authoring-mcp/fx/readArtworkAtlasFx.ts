import { readFile } from "node:fs/promises";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import { Effect } from "effect";

import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";
import type { OwnedStudioProjectRepository } from "~/project-authoring/type/OwnedStudioProjectRepository";
import { ArtworkAtlasFontUrl } from "../constant/ArtworkAtlasFontUrl";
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

/** Resvg exposes premultiplied pixels; the shared encoder accepts straight RGBA. */
const readStraightPixelsFn = (source: Uint8Array) => {
	const pixels = source.slice();
	for (let offset = 0; offset < pixels.length; offset += 4) {
		const alpha = pixels[offset + 3]!;
		if (alpha === 0 || alpha === 255) continue;
		for (let channel = 0; channel < 3; channel += 1)
			pixels[offset + channel] = Math.min(
				255,
				Math.round((pixels[offset + channel]! * 255) / alpha),
			);
	}
	return pixels;
};

// Resvg initializes its process-wide WASM binding once; concurrent atlases share that initialization.
let renderingResources: Promise<Buffer> | undefined;
const loadRenderingResourcesFx = Effect.tryPromise({
	try: () => {
		renderingResources ??= Promise.all([
			readFile(ArtworkAtlasFontUrl),
			readFile(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm"))),
		])
			.then(async ([font, wasm]) => {
				await initWasm(wasm);
				return font;
			})
			.catch((cause) => {
				renderingResources = undefined;
				throw cause;
			});
		return renderingResources;
	},
	catch: (cause) =>
		new Error("Artwork atlas renderer could not be initialized.", {
			cause,
		}),
});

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
	const layers: string[] = [];
	for (const [index, artwork] of input.artworks.entries()) {
		const preview = yield* readArtworkPreviewFx({
			repository,
			projectId,
			artworkId: artwork.artworkId,
			maxDimension: cellSize,
		});
		const left =
			(index % columns) * (cellSize + cellGap) + Math.floor((cellSize - preview.width) / 2);
		const top =
			Math.floor(index / columns) * (cellSize + cellGap) +
			Math.floor((cellSize - preview.height) / 2);
		layers.push(
			`<image x="${left}" y="${top}" width="${preview.width}" height="${preview.height}" href="data:image/png;base64,${preview.bytes.toString("base64")}"/>`,
		);
	}
	const outlines = input.artworks
		.map((artwork, index) => {
			const x = (index % columns) * (cellSize + cellGap);
			const y = Math.floor(index / columns) * (cellSize + cellGap);
			const outline = `<rect x="${x + 1}" y="${y + 1}" width="${cellSize - 2}" height="${cellSize - 2}" fill="none" stroke="#d765a2" stroke-opacity="0.8" stroke-width="2"/>`;
			if (!artwork.showArtworkId) return outline;
			const label = escapeXmlFn(String(artwork.artworkId));
			const naturalWidth = String(artwork.artworkId).length * 8;
			const fittedWidth = Math.min(naturalWidth, cellSize - 16);
			return `${outline}<rect x="${x + 2}" y="${y + cellSize - 29}" width="${cellSize - 4}" height="27" fill="#16101f" fill-opacity="0.85"/><text x="${x + 8}" y="${y + cellSize - 10}" fill="#ffffff" font-family="Noto Sans Mono" font-size="13" textLength="${fittedWidth}" lengthAdjust="spacingAndGlyphs">${label}</text>`;
		})
		.join("");
	const font = yield* loadRenderingResourcesFx;
	const pixels = yield* Effect.try({
		try: () => {
			const renderer = new Resvg(
				`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${layers.join("")}${outlines}</svg>`,
				{
					font: {
						fontBuffers: [
							font,
						],
						defaultFontFamily: "Noto Sans Mono",
					},
				},
			);
			try {
				const image = renderer.render();
				try {
					return readStraightPixelsFn(image.pixels);
				} finally {
					image.free();
				}
			} finally {
				renderer.free();
			}
		},
		catch: (cause) =>
			new Error("Artwork atlas could not be rendered.", {
				cause,
			}),
	});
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
