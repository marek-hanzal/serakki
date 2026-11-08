import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

/** Project-wide meaning only; each live Counter owns its numbers. */
export const CounterSchema = z
	.strictObject({
		uid: IdSchema.regex(/^(?!__proto__$)/u, "Counter UID cannot be __proto__.").describe(
			"Stable project-wide Counter identity.",
		),
		title: TitleSchema.describe("The English Counter name; references use UID."),
	})
	.meta({
		id: "CounterSchema",
	});
export type CounterSchema = typeof CounterSchema;
export namespace CounterSchema {
	export type Type = z.infer<CounterSchema>;
}
