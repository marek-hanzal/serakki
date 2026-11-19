import type { z } from "zod";
import type { RangeSchema } from "~/production-condition/schema/RangeSchema";

/** Presents authored inclusive bounds, including an empty range while editing a draft. */
export const formatConditionRangeFn = ({
	min,
	max,
}: Pick<z.infer<typeof RangeSchema>, "min" | "max">): string => {
	if (min !== undefined && min === max) return `= ${min}`;
	if (min === undefined) return max === undefined ? "—" : `≤ ${max}`;
	return max === undefined ? `≥ ${min}` : `${min}–${max}`;
};
