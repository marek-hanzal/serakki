import type { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Row-major playable cells shared by every runtime instance of one definition; pathing and occupancy belong to the C++ engine. */
export interface SpaceTopology {
	readonly cells: readonly PositionSchema.Type[];
}
