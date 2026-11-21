import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceTopology } from "~/space/type/SpaceTopology";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

const maxAxis = 64;

/** Lists the unmasked cells of one bounded geometry in row-major order; out-of-range mask entries are ignored. */
export const compileSpaceTopologyFn = ({ width, height, mask }: SpaceGeometry): SpaceTopology => {
	if (
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		width <= 0 ||
		height <= 0 ||
		width > maxAxis ||
		height > maxAxis
	)
		return {
			cells: [],
		};
	const masked = new Set(mask.map(({ x, y }) => `${x}:${y}`));
	const cells: PositionSchema.Type[] = [];
	for (let y = 0; y < height; y += 1)
		for (let x = 0; x < width; x += 1)
			if (!masked.has(`${x}:${y}`))
				cells.push({
					x,
					y,
				});
	return {
		cells,
	};
};
