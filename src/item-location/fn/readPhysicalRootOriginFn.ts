import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";

/** A physical root retains its home origin; internally owned items have no origin of their own. */
export const readPhysicalRootOriginFn = (
	location: LocationSchema.Type,
): BoardLocationSchema.Type | undefined => {
	// biome-ignore lint/plugin/no-switch: Profiled commit-validation hot path: avoid a ts-pattern matcher per physical-root read.
	switch (location.scope) {
		case "board":
			return location;
		case "delivery":
		case "terminal":
			return location.origin;
		case "input":
		case "job":
		case "reserved":
		case "stack":
			return undefined;
		default:
			return location satisfies never;
	}
};
