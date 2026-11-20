/** First differing path between two canonical values, in deterministic traversal order. */
export interface ParityDivergence {
	readonly path: string;
	readonly reference: unknown;
	readonly candidate: unknown;
}

const excerptFn = (value: unknown) => {
	const text = JSON.stringify(value);
	return text === undefined || text.length <= 400 ? value : `${text.slice(0, 400)}…`;
};

export const findParityDivergenceFn = (
	reference: unknown,
	candidate: unknown,
	path = "$",
): ParityDivergence | null => {
	if (Object.is(reference, candidate)) return null;
	const differentFn = () => ({
		path,
		reference: excerptFn(reference),
		candidate: excerptFn(candidate),
	});
	if (Array.isArray(reference) && Array.isArray(candidate)) {
		const length = Math.max(reference.length, candidate.length);
		for (let index = 0; index < length; index++) {
			if (index >= reference.length || index >= candidate.length)
				return {
					path: `${path}.length`,
					reference: reference.length,
					candidate: candidate.length,
				};
			const found = findParityDivergenceFn(
				reference[index],
				candidate[index],
				`${path}[${index}]`,
			);
			if (found) return found;
		}
		return null;
	}
	if (
		typeof reference !== "object" ||
		typeof candidate !== "object" ||
		reference === null ||
		candidate === null ||
		Array.isArray(reference) !== Array.isArray(candidate)
	)
		return differentFn();
	const keys = [
		...new Set([
			...Object.keys(reference),
			...Object.keys(candidate),
		]),
	].sort();
	for (const key of keys) {
		if (!Object.hasOwn(reference, key) || !Object.hasOwn(candidate, key))
			return {
				path: `${path}.${key}`,
				reference: excerptFn(Reflect.get(reference, key)),
				candidate: excerptFn(Reflect.get(candidate, key)),
			};
		const found = findParityDivergenceFn(
			Reflect.get(reference, key),
			Reflect.get(candidate, key),
			`${path}.${key}`,
		);
		if (found) return found;
	}
	return null;
};
