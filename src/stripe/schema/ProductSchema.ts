import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PriceSchema } from "./PriceSchema";
import { BillingCountrySchema } from "./BillingCountrySchema";

/** Public offer projection. Applications include base content; additional content is a serapack. */
export const ProductSchema = z.strictObject({
	id: IdSchema,
	license: IdSchema,

	name: z.string().min(1),
	description: z.string().optional(),
	consent: z.string().min(1).max(1200).optional(),
	countries: z.array(BillingCountrySchema).min(1).optional(),
	price: PriceSchema.nullable(),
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
