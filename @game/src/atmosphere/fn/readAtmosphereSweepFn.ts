import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";

/** An Atmosphere selection command crosses normalized Board X with a fixed left-to-right soft front. */
export const readAtmosphereSweepFn = (
	progress: number,
	position: AtmosphereSamplePosition,
): number => {
	const coordinate = Math.max(0, Math.min(1, position.x));
	const value = (progress * 1.5 - coordinate) / 0.5;
	const clamped = Math.max(0, Math.min(1, value));
	return clamped * clamped * (3 - 2 * clamped);
};
