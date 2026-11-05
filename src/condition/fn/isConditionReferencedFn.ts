const referenceFields = new Set([
	"available",
	"visible",
	"conditionUid",
	"unlock",
]);

/** Draft references use the same four fields on Item and Space consumers. */
export const isConditionReferencedFn = (owner: object, uid: string): boolean => {
	const pending = [
		owner,
	];
	let current = pending.pop();
	while (current !== undefined) {
		for (const [key, value] of Object.entries(current)) {
			if (key === "conditions") continue;
			if (value === uid && referenceFields.has(key)) return true;
			if (typeof value === "object" && value !== null) pending.push(value);
		}
		current = pending.pop();
	}
	return false;
};
