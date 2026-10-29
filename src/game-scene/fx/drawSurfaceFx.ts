import { Effect } from "effect";
import type { Graphics } from "pixi.js";

import { readSurfaceRadiusFn } from "~/game-scene/fn/readSurfaceRadiusFn";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";

interface DrawSurfaceProps {
	readonly graphics: Graphics;
	readonly lineColor: number;
	readonly slotColors: readonly [
		number,
		number,
	];
	readonly surface: SurfaceLayout | null;
	readonly surfaceColor: number;
	readonly showGridLines?: boolean;
	/** Main Board retains white geometry so changing light only updates two tints. */
	readonly slotGraphics?: readonly [
		Graphics,
		Graphics,
	];
}

/** Paints one checkerboard grid without retaining layout or palette state. */
export const drawSurfaceFx = Effect.fn("drawSurfaceFx")(function* ({
	graphics,
	lineColor,
	slotColors,
	surface,
	surfaceColor,
	showGridLines = true,
	slotGraphics,
}: DrawSurfaceProps) {
	graphics.clear();
	for (const cells of slotGraphics ?? []) cells.clear();
	if (surface === null) {
		graphics.visible = false;
		for (const cells of slotGraphics ?? []) cells.visible = false;
		return;
	}
	graphics.visible = true;
	for (const cells of slotGraphics ?? []) cells.visible = true;
	const radius = readSurfaceRadiusFn(surface);
	if (slotGraphics === undefined)
		graphics.roundRect(surface.x, surface.y, surface.width, surface.height, radius).fill({
			alpha: 0.78,
			color: surfaceColor,
		});
	for (let y = 0; y < surface.rows; y += 1) {
		for (let x = 0; x < surface.columns; x += 1) {
			const parity = (x + y) % 2;
			const cells = slotGraphics?.[parity] ?? graphics;
			cells
				.rect(
					surface.x + x * surface.cellSize,
					surface.y + y * surface.cellSize,
					surface.cellSize,
					surface.cellSize,
				)
				.fill({
					alpha: slotGraphics === undefined ? 0.92 : 1,
					color: slotGraphics === undefined ? slotColors[parity] : 0xffffff,
				});
			if (showGridLines) {
				if (slotGraphics !== undefined)
					graphics.rect(
						surface.x + x * surface.cellSize,
						surface.y + y * surface.cellSize,
						surface.cellSize,
						surface.cellSize,
					);
				graphics.stroke({
					alpha: 0.55,
					color: lineColor,
					width: 1,
				});
			}
		}
	}
	if (showGridLines)
		graphics.roundRect(surface.x, surface.y, surface.width, surface.height, radius).stroke({
			color: lineColor,
			width: 1,
		});
});
