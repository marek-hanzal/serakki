import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { RuleSchema } from "~/rule/schema/RuleSchema";

/** One embedded AND group; its optional NOT applies after its Rules combine. */
export const RuleSetSchema = z
	.object({
		uid: IdSchema.describe(
			"Immutable rule group UID, unique across its owning Item or Space's Conditions.",
		),
		title: TitleSchema,
		not: z
			.boolean()
			.default(false)
			.describe(
				"Negates the whole AND group: when true, this group passes if at least one of its Rules fails after that Rule's own negation.",
			),
		rules: z
			.array(RuleSchema)
			.min(1, "Add at least one Rule before saving this group.")
			.describe("Rules combined with AND in authored order."),
	})
	.strict()
	.meta({
		id: "RuleSetSchema",
		description:
			"A Condition's embedded AND group with optional whole-group negation, applied after each Rule's own negation.",
	});

export type RuleSetSchema = typeof RuleSetSchema;

export namespace RuleSetSchema {
	export type Type = z.infer<RuleSetSchema>;
}
