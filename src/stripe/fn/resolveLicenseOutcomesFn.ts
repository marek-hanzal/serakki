import type { LicenseOutcomeSchema } from "../schema/LicenseOutcomeSchema";

/** A valid second purchase preserves ownership when another purchase is lost or refunded. */
export const resolveLicenseOutcomesFn = (
	purchases: readonly LicenseOutcomeSchema.Type[],
): readonly LicenseOutcomeSchema.Type[] => {
	const priority = {
		inactive: 0,
		hold: 1,
		active: 2,
	};
	const outcomes = new Map<string, LicenseOutcomeSchema.Type>();
	for (const purchase of purchases) {
		const previous = outcomes.get(purchase.product);
		if (previous === undefined || priority[purchase.state] > priority[previous.state])
			outcomes.set(purchase.product, purchase);
	}
	return [
		...outcomes.values(),
	];
};
