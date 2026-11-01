import { z } from "zod";
import { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import { BaseSchema } from "./BaseSchema";

/** Rules may observe global presence; actionable input queries remain Board-local. */
export const ConditionQuerySchema = z
	.object({
		...BaseSchema.shape,
		distance: z.enum([
			...DistanceSchema.options,
			"spaces",
		]),
	})
	.strict()
	.meta({
		id: "ConditionQuerySchema",
		description:
			"A rule-condition item query. Board distances use the physical origin Board. Spaces counts each matching live identity once across all Spaces and independent Inventory Boards, including held material. Ordinary movement or storage does not hide an item.",
	});
export type ConditionQuerySchema = typeof ConditionQuerySchema;
export namespace ConditionQuerySchema {
	export type Type = z.infer<ConditionQuerySchema>;
}
