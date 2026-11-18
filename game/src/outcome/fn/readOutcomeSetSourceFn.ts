import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

/** An implicit set has no array slot in the authored root. */
export const readOutcomeSetSourceFn = (
	outcome: OutcomePlanSchema.Type | undefined,
	index: number,
): readonly (string | number)[] =>
	outcome?.type === "roll-set"
		? [
				"sets",
				index,
			]
		: [];
