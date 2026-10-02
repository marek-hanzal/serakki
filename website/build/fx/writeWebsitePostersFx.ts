import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import sharp, { type OverlayOptions } from "sharp";

import type { ExtractedSerapack } from "~/serapack-admission/type/ExtractedSerapack";
import type { WebsiteBindingsSchema } from "../../src/playground/schema/WebsiteBindingsSchema";

export namespace writeWebsitePostersFx {
	export interface Props {
		readonly pack: ExtractedSerapack;
		readonly publicRoot: string;
		readonly boards: WebsiteBindingsSchema.Type["boards"];
		readonly lines: WebsiteBindingsSchema.Type["lines"];
	}
}

/** Native fallbacks follow the packed Template and Item compositions, never a second authored board. */
export const writeWebsitePostersFx = Effect.fn("writeWebsitePostersFx")(
	({ pack, publicRoot, boards, lines }: writeWebsitePostersFx.Props) =>
		Effect.tryPromise({
			try: async () => {
				const resources = new Map(
					pack.resources
						.filter((resource) => resource.type === "artwork")
						.map((resource) => [
							resource.uid,
							resource.path,
						]),
				);
				const posters = [
					...Object.entries(boards)
						.filter(([slot]) => slot !== "editor")
						.map(([slot, uid]) => ({
							uid,
							file: `board-demo/${slot}.webp`,
							width: 900,
							height: 583,
						})),
					{
						uid: lines.game?.boardUid,
						file: "production-demo/poster.webp",
						width: 1200,
						height: 720,
					},
					{
						uid: boards.editor,
						file: "starting-board.webp",
						width: 1200,
						height: 780,
					},
				];
				for (const poster of posters) {
					const template = pack.config.templates?.find(
						(candidate) => candidate.uid === poster.uid,
					);
					if (template === undefined) continue;
					const padding = Math.round(poster.width * 0.055);
					const cellSize = Math.floor(
						Math.min(
							(poster.width - padding * 2) / template.width,
							(poster.height - padding * 2) / template.height,
						),
					);
					const left = Math.round((poster.width - template.width * cellSize) / 2);
					const top = Math.round((poster.height - template.height * cellSize) / 2);
					const squares: string[] = [];
					for (let y = 0; y < template.height; y += 1) {
						for (let x = 0; x < template.width; x += 1) {
							const color = (x + y) % 2 === 0 ? "#1c1223" : "#302037";
							squares.push(
								`<rect x="${left + x * cellSize}" y="${top + y * cellSize}" width="${cellSize}" height="${cellSize}" fill="${color}" fill-opacity="0.92"/>`,
							);
						}
					}
					const background = Buffer.from(
						`<svg xmlns="http://www.w3.org/2000/svg" width="${poster.width}" height="${poster.height}"><rect width="100%" height="100%" fill="#191120"/>${squares.join("")}</svg>`,
					);
					const layers: OverlayOptions[] = [];
					for (const cell of template.board) {
						const item = pack.config.items[cell.itemUid];
						if (item === undefined)
							throw new Error(`Poster Item ${cell.itemUid} is missing.`);
						const faceSize = cellSize * item.artwork.scale;
						const inset = (cellSize - faceSize) / 2;
						// The canonical renderer places a two-layer composition at opposing tile corners.
						const artworkSize = Math.max(
							1,
							Math.round(faceSize * (item.artwork.default.length === 2 ? 0.75 : 1)),
						);
						for (const [index, uid] of item.artwork.default.entries()) {
							const source = resources.get(uid);
							if (source === undefined)
								throw new Error(`Poster Artwork ${uid} is missing.`);
							const offset = index === 0 ? 0 : faceSize - artworkSize;
							layers.push({
								input: await sharp(source)
									.resize(artworkSize, artworkSize)
									.png()
									.toBuffer(),
								left: Math.round(left + cell.x * cellSize + inset + offset),
								top: Math.round(top + cell.y * cellSize + inset + offset),
							});
						}
					}
					const target = join(publicRoot, "media", poster.file);
					await mkdir(dirname(target), {
						recursive: true,
					});
					await sharp(background)
						.composite(layers)
						.webp({
							quality: 86,
						})
						.toFile(target);
				}
			},
			catch: (cause) =>
				new Error("Website Board posters could not be generated from the Serapack.", {
					cause,
				}),
		}),
);
