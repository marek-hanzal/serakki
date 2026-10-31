import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** A blocked pair retains its exact Condition and selected primitive even without a hint. */
export const LineRuleBlockerSchema = z
	.strictObject({
		type: z.enum([
			"enable-rule-unmet",
			"disable-rule-active",
		]),
		conditionUid: IdSchema,
		ruleSetUid: IdSchema,
		ruleIndex: NonNegativeIntegerSchema,
		hint: z.string().optional(),
	})
	.meta({
		id: "LineRuleBlockerSchema",
	});
export type LineRuleBlockerSchema = typeof LineRuleBlockerSchema;
export namespace LineRuleBlockerSchema {
	export type Type = z.infer<LineRuleBlockerSchema>;
}
