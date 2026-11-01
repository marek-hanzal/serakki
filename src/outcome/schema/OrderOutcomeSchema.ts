import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSelectorSchema } from "~/item-definition/schema/ItemSelectorSchema";
import { QuerySchema } from "~/item-query/schema/QuerySchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

export const OrderOutcomeSchema = z
	.object({
		type: z.literal("order"),
		target: z.discriminatedUnion("type", [
			z
				.object({
					type: z.literal("self"),
				})
				.strict(),
			z
				.object({
					type: z.literal("query"),
					query: QuerySchema.extend({
						selector: ItemSelectorSchema,
					}),
				})
				.strict(),
		]),
		productionUid: IdSchema,
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "OrderOutcomeSchema",
		description:
			"Order one exact Production use through normal player queue admission. Self is the captured exact execution subject and does nothing after that identity is retired; a query selects one Item definition in spatial reach and tries nearest candidates until one accepts. Missing Material supply may wait in the ordinary queue; Counter affordability is checked now and paid only at start. No accepting candidate blocks the complete owning attempt.",
	});
export type OrderOutcomeSchema = typeof OrderOutcomeSchema;
export namespace OrderOutcomeSchema {
	export type Type = z.infer<OrderOutcomeSchema>;
}
