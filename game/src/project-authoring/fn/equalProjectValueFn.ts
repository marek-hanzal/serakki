// Canonical project sections are JSON values; object key order is not a change.
export const equalProjectValueFn = (left: unknown, right: unknown): boolean => {
	if (Object.is(left, right)) return true;
	if (left === null || right === null || typeof left !== "object" || typeof right !== "object")
		return false;
	if (Array.isArray(left) || Array.isArray(right))
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((value, index) => equalProjectValueFn(value, right[index]))
		);
	const keys = Object.keys(left);
	return (
		keys.length === Object.keys(right).length &&
		keys.every(
			(key) =>
				Object.hasOwn(right, key) &&
				equalProjectValueFn(Reflect.get(left, key), Reflect.get(right, key)),
		)
	);
};
