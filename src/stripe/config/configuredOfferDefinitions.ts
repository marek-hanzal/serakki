import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PriceSchema } from "~/stripe/schema/PriceSchema";
import { ProductSchema } from "~/stripe/schema/ProductSchema";
import configuration from "../../../infra/stripe.json";

const OfferDefinitionSchema = z
	.strictObject({
		name: ProductSchema.shape.name,
		stage: ProductSchema.shape.stage,
		active: z.boolean(),
		prices: z
			.partialRecord(PriceSchema.shape.currency, PriceSchema.shape.amount)
			.refine(
				(prices) =>
					Object.keys(prices).length === 0 ||
					PriceSchema.shape.currency.options.every(
						(currency) => prices[currency] !== undefined,
					),
				"Configured offers require both currencies or an explicit empty price map.",
			),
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
			(Object.hasOwn(product.discounts, product.discount) &&
				Object.keys(product.prices).length > 0),
		"A configured discount must select a named discount on a priced offer.",
	);

export // This is the sole application import of the authored offers. Native IDs, tax and grants stay with Terraform.
const configuredOfferDefinitions = z.record(IdSchema, OfferDefinitionSchema).parse(
	Object.fromEntries(
		Object.entries(configuration.products).map(([license, product]) => [
			license,
			{
				name: product.name,
				stage: product.stage,
				active: product.active,
				prices: product.prices,
				discounts: product.discounts,
				discount: product.discount,
			},
		]),
	),
);
