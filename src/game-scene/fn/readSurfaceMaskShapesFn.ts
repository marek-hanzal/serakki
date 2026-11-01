import { readSurfaceRadiusFn } from "~/game-scene/fn/readSurfaceRadiusFn";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { readSpaceCellsFn } from "~/space/fn/readSpaceCellsFn";

/** One silhouette plan serves the receiving mask and its decorative contact shadow. */
export const readSurfaceMaskShapesFn = ({
	surface,
	geometry,
}: {
	readonly surface: SurfaceLayout | null;
	readonly geometry: SpaceGeometry;
}) => {
	if (surface === null) return [];
	if (geometry.mask.length === 0)
		return [
			{
				x: surface.x,
				y: surface.y,
				width: surface.width,
				height: surface.height,
				radius: readSurfaceRadiusFn(surface),
			},
		];
	const shapes: {
		x: number;
		y: number;
		width: number;
		height: number;
		radius: number;
	}[] = [];
	const cells = readSpaceCellsFn({
		geometry,
	});
	let start: number | undefined;
	let row = 0,
		end = 0;
	for (let index = 0; index <= cells.length; index++) {
		const cell = cells[index];
		if (start !== undefined && (cell === undefined || cell.y !== row || cell.x !== end + 1)) {
			shapes.push({
				x: surface.x + start * surface.cellSize,
				y: surface.y + row * surface.cellSize,
				width: (end - start + 1) * surface.cellSize,
				height: surface.cellSize,
				radius: 0,
			});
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
	return shapes;
};
