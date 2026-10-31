import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const CounterStateIssueSchema = z
	.object({
		type: z.literal("item:counter"),
		itemId: IdSchema,
		counterUid: IdSchema,
		reason: z.enum([
			"missing",
			"unexpected",
			"invalid",
		]),
	})
	.strict()
	.meta({
		id: "CounterStateIssueSchema",
	});
export type CounterStateIssueSchema = typeof CounterStateIssueSchema;
export namespace CounterStateIssueSchema {
	export type Type = z.infer<CounterStateIssueSchema>;
}
