import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const HasCounterRuleSchema = z
	.strictObject({
		type: z.literal("has-counter"),
		counterUid: IdSchema.describe(
			"Counter whose presence on Self is checked; NOT checks its absence, and no value is read.",
		),
	})
	.meta({
		id: "HasCounterRuleSchema",
		description:
			"Whether exact Self has this catalog Counter. Always evaluable; ordinary NOT tests absence.",
	});
