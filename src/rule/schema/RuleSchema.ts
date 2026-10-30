import { z } from "zod";

import { NonEmptyStringSchema } from "~/game-value/schema/NonEmptyStringSchema";
import { CountSchema } from "~/production-condition/schema/CountSchema";
import { ExistsSchema } from "~/production-condition/schema/ExistsSchema";
import { InStackSchema } from "~/production-condition/schema/InStackSchema";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";

const fields = {
	not: z.boolean().default(false).describe("Whether to negate this primitive's result."),
	hintTrue: NonEmptyStringSchema.optional().describe(
		"Optional player hint for a true primitive result before negation; negation preserves the explanation.",
	),
	hintFalse: NonEmptyStringSchema.optional().describe(
		"Optional player hint for a false primitive result before negation; negation preserves the explanation.",
	),
};

/** Anonymous boolean facts; reusable identity belongs to the enclosing RuleSet. */
export const RuleSchema = z
	.discriminatedUnion("type", [
		ExistsSchema.safeExtend(fields).meta({
			...ExistsSchema.meta(),
			id: "rule.ExistsSchema",
		}),
		CountSchema.safeExtend(fields).meta({
			...CountSchema.meta(),
			id: "rule.CountSchema",
		}),
		RangeSchema.safeExtend(fields).meta({
			...RangeSchema.meta(),
			id: "rule.RangeSchema",
		}),
		InStackSchema.safeExtend(fields).meta({
			...InStackSchema.meta(),
			id: "rule.InStackSchema",
			description:
				"Checks whether the exact supplied subject is sleeping, held by a sleeping form, or inside an Inventory whose ownership ancestry includes a sleeping form. An active top is not in-stack merely because it has predecessors.",
		}),
		z
			.object({
				type: z.literal("constant"),
				value: z.boolean(),
				...fields,
			})
			.strict(),
	])
	.meta({
		id: "RuleSchema",
		description:
			"One anonymous boolean primitive with optional negation and hints for the observed fact before negation.",
	});

export type RuleSchema = typeof RuleSchema;

export namespace RuleSchema {
	export type Type = z.infer<RuleSchema>;
}
