import { z } from "zod";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

/** An Item's timed Lines share queue capacity. */
export const ProductionSchema = z
	.strictObject({
		maxQueueSize: PositiveIntegerSchema.default(1).describe(
			"Maximum accepted active and queued work for this Item.",
		),
		lines: z
			.array(ProductionLineSchema)
			.default([])
			.describe("Timed Lines owned by this Production."),
	})
	.meta({
		id: "ProductionSchema",
		description: "An Item capability with timed Lines and shared queue capacity.",
	});
export type ProductionSchema = typeof ProductionSchema;
export namespace ProductionSchema {
	export type Type = z.infer<ProductionSchema>;
}
