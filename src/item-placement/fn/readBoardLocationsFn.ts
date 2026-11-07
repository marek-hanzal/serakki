import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { readSpaceCellsFn } from "~/space/fn/readSpaceCellsFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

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
			scope: "board",
			space,
			position,
		}),
	);
};
