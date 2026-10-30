import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import type { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";
import { readAtmosphereFrontCoordinateFn } from "~/atmosphere/fn/readAtmosphereFrontCoordinateFn";

/** The entire front enters and leaves within 0..1; coordinates are normalized to the Board, never the viewport. */
export const readAtmosphereSweepFn = (
	progress: number,
	sweep: AtmosphereSweepSchema.Type,
	position: AtmosphereSamplePosition,
): number => {
	const coordinate = readAtmosphereFrontCoordinateFn(sweep, position);
	const value =
		sweep.angle === null
			? progress
			: (progress * (1 + sweep.softness) - coordinate) / sweep.softness;
	const clamped = Math.max(0, Math.min(1, value));
	return clamped * clamped * (3 - 2 * clamped);
};
