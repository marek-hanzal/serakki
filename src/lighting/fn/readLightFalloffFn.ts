/** Softened inverse-square propagation in Board cells, with a smooth finite support at the authored radius. */
export const readLightFalloffFn = (distance: number, radius: number): number => {
	if (distance >= radius) return 0;
	const squared = Math.max(0, distance) ** 2;
	const window = 1 - (squared / (radius * radius)) ** 2;
	return (window * window) / (1 + squared);
};
