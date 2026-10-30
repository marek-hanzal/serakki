import { Effect } from "effect";
import type { Graphics } from "pixi.js";

import { readSurfaceRadiusFn } from "~/game-scene/fn/readSurfaceRadiusFn";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";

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
	// Adjacent cells share one rectangle, avoiding interior seams and needless triangles.
	for (let y = 0; y < geometry.height; y += 1) {
		let start: number | undefined;
		for (let x = 0; x <= geometry.width; x += 1) {
			const enabled = isSpaceCellFn({
				geometry,
				position: {
					x,
					y,
				},
			});
			if (enabled && start === undefined) start = x;
			if (enabled || start === undefined) continue;
			graphics.rect(
				surface.x + start * surface.cellSize,
				surface.y + y * surface.cellSize,
				(x - start) * surface.cellSize,
				surface.cellSize,
			);
			start = undefined;
		}
	}
	graphics.fill(0xffffff);
});
