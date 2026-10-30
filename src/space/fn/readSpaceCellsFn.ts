import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

/** Enumerates the same playable geometry in row-major order without scanning the mask per cell. */
export const readSpaceCellsFn = ({ geometry }: { readonly geometry: SpaceGeometry }) => {
	const disabled = new Set(geometry.mask.map(({ x, y }) => `${x},${y}`));
	const cells: PositionSchema.Type[] = [];
	for (let y = 0; y < geometry.height; y += 1) {
		for (let x = 0; x < geometry.width; x += 1) {
			if (disabled.has(`${x},${y}`)) continue;
			cells.push({
				x,
				y,
			});
		}
	}
	return cells;
};
