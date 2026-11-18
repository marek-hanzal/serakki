/** Canonical hundredths for an admitted value; technical and authored bounds retain their owners. */
export const normalizeCounterNumberFn = (value: number): number => {
	const units = Math.round(value * 100);
	return units === 0 ? 0 : units / 100;
};
