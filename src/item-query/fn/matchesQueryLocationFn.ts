import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";

/** Shared spatial reach for runtime queries and material sources, including delivery origins. */
export const matchesQueryLocationFn = ({
	location,
	origin,
	query,
}: {
	readonly location: BoardLocationSchema.Type;
	readonly origin?: BoardLocationSchema.Type;
	readonly query: QuerySchema.Type;
}): boolean => {
	return (
		origin !== undefined &&
		matchesBoardDistanceFn({
			location,
			origin,
			distance: query.distance,
		})
	);
};
