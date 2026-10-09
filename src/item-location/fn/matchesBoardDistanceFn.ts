import { match } from "ts-pattern";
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
	return match(reach)
		.with("any", () => true)
		.with("self", () => distance === 0)
		.with("close", () => distance === 1)
		.with("near-close", () => distance > 0 && distance <= 2)
		.with("near", () => distance === 2)
		.with("far", () => distance > 0)
		.exhaustive();
};
