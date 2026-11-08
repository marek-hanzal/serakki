import { compareRuntimeIdentityFn } from "~/runtime-identity/fn/compareRuntimeIdentityFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Local selection uses Chebyshev order; remote selection has no distance origin. */
export const compareItemQueryCandidatesFn = ({
	left,
	right,
	origin,
}: {
	readonly left: RuntimeItemSchema.Type;
	readonly right: RuntimeItemSchema.Type;
	readonly origin?: BoardLocationSchema.Type;
}) => {
	const distanceFn = (item: RuntimeItemSchema.Type) => {
		if (origin === undefined) return 0;
		return Math.max(
			Math.abs(item.location.position.x - origin.position.x),
			Math.abs(item.location.position.y - origin.position.y),
		);
	};
	return (
		distanceFn(left) - distanceFn(right) ||
		left.location.position.y - right.location.position.y ||
		left.location.position.x - right.location.position.x ||
		compareRuntimeIdentityFn(left.id, right.id)
	);
};
