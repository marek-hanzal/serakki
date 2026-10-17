/** Failed account entry links keep only the schema-admitted return destination and never retain provider fields. */
export function readAccountEntryErrorRedirectFn(
	entry: "/login" | "/register",
	search: Readonly<Record<string, unknown>>,
	returnTo: string | undefined,
) {
	if (!Object.hasOwn(search, "error")) return undefined;
	const to: "/login/link-expired" | "/register/link-expired" =
		entry === "/login" ? "/login/link-expired" : "/register/link-expired";
	return {
		to,
		search: {
			return: returnTo,
		},
		replace: true,
		headers: {
			"Cache-Control": "no-store",
			"Referrer-Policy": "no-referrer",
		},
	};
}
