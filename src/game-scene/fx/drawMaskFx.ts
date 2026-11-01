import { Effect } from "effect";
import type { Graphics } from "pixi.js";
import { readSurfaceMaskShapesFn } from "~/game-scene/fn/readSurfaceMaskShapesFn";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

/** The receiving surface is the same enabled-cell silhouette used by Board AO. */
export const drawMaskFx = Effect.fn("drawMaskFx")(function* ({
	graphics,
	surface,
	geometry,
}: {
	readonly graphics: Graphics;
	readonly surface: SurfaceLayout | null;
	readonly geometry: SpaceGeometry;
}) {
	graphics.clear();
	const shapes = readSurfaceMaskShapesFn({
		surface,
		geometry,
	});
	if (shapes.length === 0) return;
	for (const { x, y, width, height, radius } of shapes) {
		if (radius > 0) graphics.roundRect(x, y, width, height, radius);
		else graphics.rect(x, y, width, height);
	}
	graphics.fill(0xffffff);
});
