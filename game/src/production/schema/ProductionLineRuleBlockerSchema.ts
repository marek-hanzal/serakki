import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** A failed availability Condition retains its exact Condition and selected primitive even without a hint. */
export const ProductionLineRuleBlockerSchema = z
	.strictObject({
		type: z.literal("availability-unmet"),
		conditionUid: IdSchema,
		ruleSetUid: IdSchema.optional(),
		ruleIndex: NonNegativeIntegerSchema,
		hint: z.string().optional(),
	})
	.meta({
		id: "ProductionLineRuleBlockerSchema",
	});
export type ProductionLineRuleBlockerSchema = typeof ProductionLineRuleBlockerSchema;
export namespace ProductionLineRuleBlockerSchema {
	export type Type = z.infer<ProductionLineRuleBlockerSchema>;
}
