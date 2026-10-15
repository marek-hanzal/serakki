/** Login may return only to a product root on an exact configured origin; query/hash deep links survive. */
export const resolveAuthReturnFn = (
	value: string | undefined,
	origins: readonly string[],
	fallback: string,
): string => {
	if (value === undefined) return fallback;
	try {
		const url = new URL(value);
		return origins.includes(url.origin) &&
			url.pathname === "/" &&
			!url.username &&
			!url.password
			? url.href
			: fallback;
	} catch {
		return fallback;
	}
};
