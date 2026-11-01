import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

/** One named disjunction of RuleSet references; Conditions never reference each other. */
export const ConditionSchema = z
	.object({
		uid: IdSchema.describe("Immutable Condition UID, unique within its owning Item or Space."),
		title: TitleSchema,
		ruleSets: z
			.array(
				z
					.object({
						ruleSetUid: IdSchema,
						not: z
							.boolean()
							.default(false)
							.describe("Whether to negate this RuleSet's result."),
					})
					.strict(),
			)
			.min(1, "Add at least one RuleSet before saving this Condition.")
			.describe("RuleSet results combined with OR after each reference's optional negation."),
	})
	.strict()
	.meta({
		id: "ConditionSchema",
		description:
			"An owner-local named Condition that is true when any of its referenced local RuleSet results is true.",
	});

export type ConditionSchema = typeof ConditionSchema;

export namespace ConditionSchema {
	export type Type = z.infer<ConditionSchema>;
}
