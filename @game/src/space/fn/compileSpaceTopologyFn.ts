import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceTopologySchema } from "~/space/schema/SpaceTopologySchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

/** All bounds, mask and static diagonal decisions belong to immutable geometry preparation. */
// biome-ignore-start lint/complexity/noExcessiveCognitiveComplexity: One geometry compiler preserves row-major cells and offsets plus exact neighbor ordering and diagonal corner guards for deterministic path ties.
export const compileSpaceTopologyFn = ({
	width,
	height,
	mask,
}: SpaceGeometry): SpaceTopologySchema.Type => {
	const count =
		Number.isInteger(width) &&
		Number.isInteger(height) &&
		width > 0 &&
		height > 0 &&
		width <= 64 &&
		height <= 64
			? width * height
			: 0;
	const playable: boolean[] = Array.from(
		{
			length: count,
		},
		() => true,
	);
	if (count === 0)
		return {
			playable,
			cells: [],
			offsets: [
				0,
			],
			edges: [],
		};
	for (const { x, y } of mask)
		if (
			// biome-ignore lint/plugin/review-long-condition: One raw coordinate must be integral and satisfy both geometry axes before it can address the dense table.
			Number.isInteger(x) &&
			Number.isInteger(y) &&
			x >= 0 &&
			y >= 0 &&
			x < width &&
			y < height
		)
			playable[y * width + x] = false;
	const cells: PositionSchema.Type[] = [];
	const offsets = [
		0,
	];
	const edges: SpaceTopologySchema.Type["edges"] = [];
	for (let index = 0; index < count; index += 1) {
		const x = index % width;
		const y = Math.floor(index / width);
		if (playable[index]) {
			cells.push({
				x,
				y,
			});
			// This exact order fixes shortest-path and equal-distance tie behavior.
			for (let dy = -1; dy <= 1; dy += 1)
				for (let dx = -1; dx <= 1; dx += 1) {
					if (dx === 0 && dy === 0) continue;
					const nextX = x + dx;
					const nextY = y + dy;
					if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) continue;
					const next = nextY * width + nextX;
					if (!playable[next]) continue;
					if (dx !== 0 && dy !== 0) {
						const first = y * width + nextX;
						const second = nextY * width + x;
						if (!playable[first] || !playable[second]) continue;
						edges.push(next, first, second);
					} else {
						edges.push(next, 65535, 65535);
					}
				}
		}
		offsets.push(edges.length / 3);
	}
	return {
		playable,
		cells,
		offsets,
		edges,
	};
};
// biome-ignore-end lint/complexity/noExcessiveCognitiveComplexity: This exception covers only the geometry compiler.
