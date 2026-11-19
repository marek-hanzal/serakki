/** Resolves a schema issue path in the draft that produced it. */
export const readStudioFormValueAtPathFn = (
	draft: unknown,
	path: readonly PropertyKey[],
): unknown => {
	let value = draft;
	for (const segment of path) {
		if (typeof value !== "object" || value === null) return undefined;
		value = Reflect.get(value, segment);
	}
	return value;
};
