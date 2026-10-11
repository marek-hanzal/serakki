import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** Availability failures retain authored indexes even when a rule has no player hint. */
export const LineRuleBlockerSchema = z
	.discriminatedUnion("type", [
		z.strictObject({
			type: z.literal("disabled"),
		}),
		z.strictObject({
			type: z.enum([
				"enable-rule-unmet",
				"disable-rule-active",
			]),
			ruleIndex: NonNegativeIntegerSchema,
			hint: z.string().optional(),
		}),
	])
	.meta({
		id: "LineRuleBlockerSchema",
	});
export type LineRuleBlockerSchema = typeof LineRuleBlockerSchema;
export namespace LineRuleBlockerSchema {
	export type Type = z.infer<LineRuleBlockerSchema>;
}
