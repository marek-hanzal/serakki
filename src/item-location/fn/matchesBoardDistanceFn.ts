import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";

/** Shared Chebyshev reach for Board queries and Move; Board spaces never mix. */
export const matchesBoardDistanceFn = ({
	location,
	origin,
	distance: reach,
}: {
	readonly location: BoardLocationSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly distance: DistanceSchema.Type;
}): boolean => {
	if (location.space !== origin.space) return false;
	const distance = Math.max(
		Math.abs(location.position.x - origin.position.x),
		Math.abs(location.position.y - origin.position.y),
	);
	// biome-ignore lint/plugin/no-switch: Profiled spatial query hot path: native dispatch avoids ts-pattern work per matched item.
	switch (reach) {
		case "any":
			return true;
		case "self":
			return distance === 0;
		case "close":
			return distance === 1;
		case "near-close":
			return distance > 0 && distance <= 2;
		case "near":
			return distance === 2;
		case "far":
			return distance > 0;
		default:
			return reach satisfies never;
	}
};
