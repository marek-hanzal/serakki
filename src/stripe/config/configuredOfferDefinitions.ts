import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PriceSchema } from "~/stripe/schema/PriceSchema";
import { ProductSchema } from "~/stripe/schema/ProductSchema";
import configuration from "../../../infra/stripe.json";

const OfferDefinitionSchema = z
	.strictObject({
		name: ProductSchema.shape.name,
		active: z.boolean(),
		price: PriceSchema.shape.amount.nullable(),
		discounts: z.record(
			IdSchema,
			ProductSchema.shape.discount.unwrap().omit({
				id: true,
			}),
		),
		discount: IdSchema.nullable(),
	})
	.refine(
		(product) =>
			product.discount === null ||
			(Object.hasOwn(product.discounts, product.discount) && product.price !== null),
		"A configured discount must select a named discount on a priced offer.",
	);

export // This is the sole application import of the authored offers. Native IDs, tax and grants stay with Terraform.
const configuredOfferDefinitions = z.record(IdSchema, OfferDefinitionSchema).parse(
	Object.fromEntries(
		Object.entries(configuration.products).map(([license, product]) => [
			license,
			{
				name: product.name,
				active: product.active,
				price: product.price,
				discounts: product.discounts,
				discount: product.discount,
			},
		]),
	),
);
