import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";

/** An implicit set has no array slot in the authored root. */
export const readOutcomeSetSourceFn = (
	outcome: OutcomeTableSchema.Type | undefined,
	index: number,
): readonly (string | number)[] =>
	outcome?.type === "roll-set"
		? [
				"sets",
				index,
			]
		: [];
