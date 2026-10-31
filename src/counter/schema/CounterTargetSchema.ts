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
			"Self is the exact caller-supplied subject. Query selects instances of one Item definition through the ordinary physical query. Rules accept any matching instance; mutations affect every selected exact instance. An empty query is false/no-op.",
	});
export type CounterTargetSchema = typeof CounterTargetSchema;
export namespace CounterTargetSchema {
	export type Type = z.infer<CounterTargetSchema>;
}
