import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const HasCounterRuleSchema = z
	.strictObject({
		type: z.literal("has-counter"),
		counterUid: IdSchema,
	})
	.meta({
		id: "HasCounterRuleSchema",
		description:
			"Whether exact Self has this catalog Counter. Always evaluable; ordinary NOT tests absence.",
	});
export type HasCounterRuleSchema = typeof HasCounterRuleSchema;
export namespace HasCounterRuleSchema {
	export type Type = z.infer<HasCounterRuleSchema>;
}
