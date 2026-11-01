import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Local selection shares Autofill's Manhattan order; remote selection has no distance origin. */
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
		if (item.location.scope !== "board") return Infinity;
		return (
			Math.abs(item.location.position.x - origin.position.x) +
			Math.abs(item.location.position.y - origin.position.y)
		);
	};
	const positionFn = (item: RuntimeItemSchema.Type) =>
		item.location.scope === "board"
			? item.location.position
			: (origin?.position ?? {
					x: 0,
					y: 0,
				});
	return (
		distanceFn(left) - distanceFn(right) ||
		positionFn(left).y - positionFn(right).y ||
		positionFn(left).x - positionFn(right).x ||
		left.id.localeCompare(right.id)
	);
};
