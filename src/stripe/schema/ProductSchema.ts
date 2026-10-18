import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PriceSchema } from "./PriceSchema";

const fields = {
	id: IdSchema,
	license: IdSchema,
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
	type: z.enum([
		"public",
		"premium",
	]),
};

/** Public catalogue projection; Stripe secrets and native object internals stay server-side. */
export const ProductSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		...fields,
		kind: z.literal("serapack"),
		pack: IdSchema,
	}),
	z.strictObject({
		...fields,
		kind: z.literal("service"),
	}),
]);

export type ProductSchema = typeof ProductSchema;
export namespace ProductSchema {
	export type Type = z.infer<ProductSchema>;
}
