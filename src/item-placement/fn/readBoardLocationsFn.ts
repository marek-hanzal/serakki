import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { readSpaceCellsFn } from "~/space/fn/readSpaceCellsFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

interface ReadBoardLocationsProps {
	readonly geometry: SpaceGeometry;
	readonly space: IdSchema.Type;
}

/** Enumerates enabled cells in one board space in row-major order. */
export const readBoardLocationsFn = ({ geometry, space }: ReadBoardLocationsProps) => {
	return readSpaceCellsFn({
		geometry,
	}).map(
		(position): BoardLocationSchema.Type => ({
			scope: LocationScopeEnumSchema.enum.Board,
			space,
			position,
		}),
	);
};
