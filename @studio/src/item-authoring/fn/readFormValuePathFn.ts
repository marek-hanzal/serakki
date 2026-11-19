export const readFormValuePathFn = (
	root: object,
	target: object,
): ReadonlyArray<PropertyKey> | undefined => {
	const visited = new Set<object>();
	const visitFn = (
		value: unknown,
		path: ReadonlyArray<PropertyKey>,
	): ReadonlyArray<PropertyKey> | undefined => {
		if (value === target) return path;
		if (typeof value !== "object" || value === null || visited.has(value)) return undefined;
		visited.add(value);
		for (const [key, child] of Object.entries(value)) {
			const segment = Array.isArray(value) ? Number(key) : key;
			const found = visitFn(child, [
				...path,
				segment,
			]);
			if (found !== undefined) return found;
		}
		return undefined;
	};
	return visitFn(root, []);
};
