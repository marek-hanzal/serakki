import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";

interface ReadNearestGridLocationProps {
	readonly locations: ReadonlyArray<BoardLocationSchema.Type>;
	readonly origin: PositionSchema.Type;
}

/** Selects the first Manhattan, row, column minimum without reordering or cloning locations. */
export const readNearestGridLocationFn = ({ locations, origin }: ReadNearestGridLocationProps) => {
	let nearest: BoardLocationSchema.Type | undefined;
	let nearestDistance = Number.POSITIVE_INFINITY;
	for (const location of locations) {
		const distance =
			Math.abs(location.position.x - origin.x) + Math.abs(location.position.y - origin.y);
		const order =
			nearest === undefined
				? -1
				: distance - nearestDistance ||
					location.position.y - nearest.position.y ||
					location.position.x - nearest.position.x;
		if (order < 0) {
			nearest = location;
			nearestDistance = distance;
		}
	}
	return nearest;
};
