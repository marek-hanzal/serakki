import { z } from "zod";
import { normalizeCounterNumberFn } from "~/counter/fn/normalizeCounterNumberFn";

/** Two decimal places within a technical guard, independent of authored gameplay bounds. */
export const CounterNumberSchema = z
	.number()
	.min(-1_000_000)
	.max(1_000_000)
	.overwrite(normalizeCounterNumberFn)
	.meta({
		id: "CounterNumberSchema",
		description:
			"A finite Counter value from -1,000,000 to 1,000,000, rounded to whole hundredths on admission. The technical guard is not an authored minimum or maximum.",
	});
export type CounterNumberSchema = typeof CounterNumberSchema;
export namespace CounterNumberSchema {
	export type Type = z.infer<CounterNumberSchema>;
}
