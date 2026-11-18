export namespace redactDiagnosticPathsFn {
	export interface Root {
		readonly path: string;
		readonly placeholder: "<app-root>" | "<data-root>";
	}
}

/** Best effort: replace the two known native roots, including their JSON string representation. */
export const redactDiagnosticPathsFn = (
	text: string,
	roots: readonly redactDiagnosticPathsFn.Root[] = [],
): string => {
	let result = text;
	for (const { path, placeholder } of [
		...roots,
	].sort((left, right) => right.path.length - left.path.length)) {
		if (path === "") continue;
		result = result
			.replaceAll(JSON.stringify(path).slice(1, -1), placeholder)
			.replaceAll(path, placeholder);
	}
	return result;
};
