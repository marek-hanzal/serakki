/** Canonical four-decimal minutes; an admitted value rounding to midnight starts the next day. */
export const normalizeGameTimeFn = (time: number): number => {
	const units = Math.round(time * 10_000) % 14_400_000;
	return units === 0 ? 0 : units / 10_000;
};
