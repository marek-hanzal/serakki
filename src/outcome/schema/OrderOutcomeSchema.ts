import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";

export const OrderOutcomeSchema = z
	.object({
		type: z.literal("order"),
		available: IdSchema.optional(),
		target: ExactItemTargetSchema,
		productionUid: IdSchema,
	})
	.strict()
	.meta({
		id: "OrderOutcomeSchema",
		description:
			"Enqueue one exact Production Line through ordinary player queue admission. Self uses the captured execution subject while it exists. A query tries Board Items of the selected definition within reach, nearest first. Queued work can wait for material inputs. Counter costs are checked for affordability when ordering and paid at work start. If no candidate accepts, the owning attempt is blocked.",
	});
export type OrderOutcomeSchema = typeof OrderOutcomeSchema;
export namespace OrderOutcomeSchema {
	export type Type = z.infer<OrderOutcomeSchema>;
}
