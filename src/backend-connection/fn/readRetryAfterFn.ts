/** Decode HTTP Retry-After into a millisecond delay at the supplied epoch time. */
export const readRetryAfterFn = (header: string | null, now: number): number | undefined => {
	if (header === null) return undefined;
	const value = header.trim();
	if (/^\d+$/.test(value)) return Number(value) * 1_000;
	// Date.parse also accepts bare numbers, which are not HTTP dates or delay-seconds.
	const date = /[a-z]/i.test(value) ? Date.parse(value) : Number.NaN;
	return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
};
