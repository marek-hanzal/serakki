import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

/** All instances borrow the Config's immutable row-major cell list without enumeration or allocation. */
export const readSpaceCellsFn = ({
	geometry,
}: {
	readonly geometry: SpaceGeometry.Prepared;
}): readonly PositionSchema.Type[] => geometry.topology.cells;
