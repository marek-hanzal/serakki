import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";

/** One named disjunction of embedded AND groups; Conditions never reference each other. */
export const ConditionSchema = z
	.object({
		uid: IdSchema.describe("Immutable Condition UID, unique within its owning Item or Space."),
		title: TitleSchema,
		ruleSets: z
			.array(RuleSetSchema)
			.min(1, "Add at least one rule group before saving this Condition.")
			.describe("Embedded AND groups combined with OR after each group's optional negation."),
	})
	.strict()
	.meta({
		id: "ConditionSchema",
		description:
			"An owner-local named Condition that is true when any of its embedded rule groups is true after group negation.",
	});

export type ConditionSchema = typeof ConditionSchema;

export namespace ConditionSchema {
	export type Type = z.infer<ConditionSchema>;
}
