/** Reserves a JSON string segment for exact identities that URI encoding cannot preserve. */
export const encodeRouteIdFn = (id: string): string =>
	id.startsWith("~") || id === "." || id === ".." || /[\uD800-\uDFFF]/u.test(id)
		? `~${JSON.stringify(id)}`
		: id;
