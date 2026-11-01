import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { RuleSchema } from "~/rule/schema/RuleSchema";

/** One named conjunction of anonymous Rules. */
export const RuleSetSchema = z
	.object({
		uid: IdSchema.describe("Immutable RuleSet UID, unique within its owning Item or Space."),
		title: TitleSchema,
		rules: z
			.array(RuleSchema)
			.min(1, "Add at least one Rule before saving this RuleSet.")
			.describe("Rules combined with AND in authored order."),
	})
	.strict()
	.meta({
		id: "RuleSetSchema",
		description: "An owner-local named RuleSet that is true when all of its Rules are true.",
	});

export type RuleSetSchema = typeof RuleSetSchema;

export namespace RuleSetSchema {
	export type Type = z.infer<RuleSetSchema>;
}
