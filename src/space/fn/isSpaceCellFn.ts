import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

/** A playable cell is inside the active definition and absent from its disabled coordinates. */
export const isSpaceCellFn = ({
	geometry,
	position,
}: {
	readonly geometry: SpaceGeometry;
	readonly position: PositionSchema.Type;
}) =>
	Number.isInteger(position.x) &&
	Number.isInteger(position.y) &&
	position.x >= 0 &&
	position.y >= 0 &&
	position.x < geometry.width &&
	position.y < geometry.height &&
	!geometry.mask.some((cell) => cell.x === position.x && cell.y === position.y);
