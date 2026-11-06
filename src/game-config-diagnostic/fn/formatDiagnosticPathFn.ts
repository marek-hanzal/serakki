/** Keep exact object keys and numeric indices distinct in one diagnostic text line. */
export const formatDiagnosticPathFn = (path: readonly PropertyKey[]): string =>
	JSON.stringify(path.map((segment) => (typeof segment === "symbol" ? String(segment) : segment)))
		.replaceAll("\u0085", "\\u0085")
		.replaceAll("\u2028", "\\u2028")
		.replaceAll("\u2029", "\\u2029");
