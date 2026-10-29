/** Radius is the outer zero-light boundary, measured in the same units as distance. */
export const readLightFalloffFn = (distance: number, radius: number): number => {
	const fraction = Math.max(0, Math.min(1, 1 - distance / radius));
	return fraction * fraction * (3 - 2 * fraction);
};
