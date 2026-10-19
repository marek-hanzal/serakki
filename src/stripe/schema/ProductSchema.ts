import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PriceSchema } from "./PriceSchema";
import { ProductStageSchema } from "./ProductStageSchema";

/** Public offer projection. Applications include base content; additional content is a serapack. */
export const ProductSchema = z.strictObject({
	id: IdSchema,
	license: IdSchema,
	stage: ProductStageSchema,
	name: z.string().min(1),
	description: z.string().optional(),
	prices: z
		.array(PriceSchema)
		.refine(
			(prices) =>
				prices.length === 0 ||
				(prices.length === PriceSchema.shape.currency.options.length &&
					new Set(prices.map((price) => price.currency)).size ===
						PriceSchema.shape.currency.options.length &&
					new Set(prices.map((price) => price.id)).size === prices.length),
		),
	discount: z
		.strictObject({
			id: IdSchema,
			name: z.string().min(1),
			percent: z.number().int().min(1).max(100),
		})
		.nullable(),
	type: z.enum([
		"public",
		"premium",
	]),
	kind: z.enum([
		"application",
		"serapack",
	]),
	pack: IdSchema,
});

export type ProductSchema = typeof ProductSchema;
export namespace ProductSchema {
	export type Type = z.infer<ProductSchema>;
}
