import { z } from "zod";

/** Two decimal places within a technical guard, independent of authored gameplay bounds. */
export const CounterNumberSchema = z.number().min(-1_000_000).max(1_000_000).multipleOf(0.01).meta({
	id: "CounterNumberSchema",
	description:
		"A finite Counter value in whole hundredths, from -1,000,000 to 1,000,000. The technical guard is not an authored minimum or maximum.",
});
export type CounterNumberSchema = typeof CounterNumberSchema;
export namespace CounterNumberSchema {
	export type Type = z.infer<CounterNumberSchema>;
}
