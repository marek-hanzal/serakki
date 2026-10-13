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
			"A rule-condition item query. Board distances use the physical origin Board. Spaces counts every matching live identity across all Spaces, including Inventories and held material, once; moving or storing an item cannot hide it. Only actual removal ends its presence.",
	});
export type ConditionQuerySchema = typeof ConditionQuerySchema;
export namespace ConditionQuerySchema {
	export type Type = z.infer<ConditionQuerySchema>;
}
