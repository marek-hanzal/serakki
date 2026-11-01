import { z } from "zod";
import { QuerySchema } from "~/item-query/schema/QuerySchema";

export const CounterTargetSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal("self"),
			})
			.strict(),
		z
			.object({
				type: z.literal("query"),
				query: QuerySchema,
			})
			.strict(),
	])
	.meta({
		id: "CounterTargetSchema",
		description:
			"Self identifies the exact caller-supplied subject. Query selects physical candidates of one Item definition. The consuming Rule, Outcome or Input defines how candidates and an empty result are handled.",
	});
export type CounterTargetSchema = typeof CounterTargetSchema;
export namespace CounterTargetSchema {
	export type Type = z.infer<CounterTargetSchema>;
}
