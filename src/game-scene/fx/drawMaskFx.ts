import { Effect } from "effect";
import type { Graphics } from "pixi.js";

import { readSurfaceRadiusFn } from "~/game-scene/fn/readSurfaceRadiusFn";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { readSpaceCellsFn } from "~/space/fn/readSpaceCellsFn";

interface DrawMaskProps {
	readonly graphics: Graphics;
	readonly surface: SurfaceLayout | null;
	readonly geometry: SpaceGeometry;
}

/** The receiving surface is the union of enabled cells; holes contribute no mask alpha. */
export const drawMaskFx = Effect.fn("drawMaskFx")(function* ({
	graphics,
	surface,
	geometry,
}: DrawMaskProps) {
	graphics.clear();
	if (surface === null) return;
	if (geometry.mask.length === 0) {
		graphics
			.roundRect(
				surface.x,
				surface.y,
				surface.width,
				surface.height,
				readSurfaceRadiusFn(surface),
			)
			.fill(0xffffff);
		return;
	}
	// Fold the shared row-major enabled cells into the same contiguous row spans.
	const cells = readSpaceCellsFn({
		geometry,
	});
	let start: number | undefined;
	let row = 0;
	let end = 0;
	for (let index = 0; index <= cells.length; index += 1) {
		const cell = cells[index];
		if (start !== undefined && (cell === undefined || cell.y !== row || cell.x !== end + 1)) {
			graphics.rect(
				surface.x + start * surface.cellSize,
				surface.y + row * surface.cellSize,
				(end - start + 1) * surface.cellSize,
				surface.cellSize,
			);
			start = undefined;
		}
		if (cell !== undefined) {
			if (start === undefined) {
				start = cell.x;
				row = cell.y;
			}
			end = cell.x;
		}
	}
	graphics.fill(0xffffff);
});
