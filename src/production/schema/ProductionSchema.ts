import { z } from "zod";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

/** Production owns the timed Lines available for immediate work starts. */
export const ProductionSchema = z
	.strictObject({
		lines: z
			.array(ProductionLineSchema)
			.default([])
			.describe(
				"Timed Production Lines that start only with an idle owner and complete inputs.",
			),
	})
	.meta({
		id: "ProductionSchema",
		description: "An Item capability that owns explicitly addressed timed Production recipes.",
	});
export type ProductionSchema = typeof ProductionSchema;
export namespace ProductionSchema {
	export type Type = z.infer<ProductionSchema>;
}
