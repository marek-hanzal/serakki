/** Reserved JSON segments preserve exact identities and never look like static file extensions. */
export const encodeRouteIdFn = (id: string): string =>
	id.startsWith("~") || id.includes(".") || /[\uD800-\uDFFF]/u.test(id)
		? `~${JSON.stringify(id).replaceAll(".", "\\u002e")}`
		: id;
