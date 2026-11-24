const readDefinedKeysFn = (value: object) =>
	Object.keys(value).filter((key) => Reflect.get(value, key) !== undefined);

// Canonical project sections are JSON values: key order and keys holding `undefined` are not changes.
// A draft's file intent is a Blob, which only equals itself.
export const equalProjectValueFn = (left: unknown, right: unknown): boolean => {
	if (Object.is(left, right)) return true;
	if (left === null || right === null || typeof left !== "object" || typeof right !== "object")
		return false;
	if (left instanceof Blob || right instanceof Blob) return false;
	if (Array.isArray(left) || Array.isArray(right))
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((value, index) => equalProjectValueFn(value, right[index]))
		);
	const keys = readDefinedKeysFn(left);
	return (
		keys.length === readDefinedKeysFn(right).length &&
		keys.every((key) => equalProjectValueFn(Reflect.get(left, key), Reflect.get(right, key)))
	);
};
