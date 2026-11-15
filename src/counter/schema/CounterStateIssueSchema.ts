import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const CounterStateIssueSchema = z
	.object({
		type: z.literal("item:counter"),
		itemId: RuntimeIdSchema,
		counterUid: IdSchema,
		reason: z.enum([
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
