/** Keep JSON embedded in Studio text on one physical line. */
export const escapeJsonLineSeparatorsFn = (json: string) =>
	json
		.replaceAll("\u0085", "\\u0085")
		.replaceAll("\u2028", "\\u2028")
		.replaceAll("\u2029", "\\u2029");
