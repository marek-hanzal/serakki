import { z } from "zod";
import configuration from "../../../infra/stripe.json";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readPriceAmountFn } from "../fn/readPriceAmountFn";
import { PriceSchema } from "../schema/PriceSchema";
import { ProductSchema } from "../schema/ProductSchema";
import type { ProductStageSchema } from "../schema/ProductStageSchema";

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

// This is the sole application import of the authored offers. Native IDs, tax and grants stay with Terraform.
const definitions = z.record(IdSchema, OfferDefinitionSchema).parse(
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

export namespace readConfiguredOfferFn {
	export interface Offer {
		readonly license: string;
		readonly name: string;
		readonly stage: ProductSchema.Type["stage"];
		readonly currency: PriceSchema.Type["currency"];
		/** Regular and final amounts are integer cents, using Checkout's discount rounding. */
		readonly regular: number;
		readonly amount: number;
		readonly discount: Omit<NonNullable<ProductSchema.Type["discount"]>, "id"> | null;
	}
}

/** Release presentation remains available before an active Product has any configured Prices. */
export const readConfiguredProductStageFn = (
	license: string,
): ProductStageSchema.Type | undefined => {
	const product = Object.hasOwn(definitions, license) ? definitions[license] : undefined;
	return product?.active ? product.stage : undefined;
};

/** Compiled presentation of authored pricing; Checkout separately admits the applied server offer. */
export const readConfiguredOfferFn = (
	license: string,
	currency: PriceSchema.Type["currency"] = "eur",
): readConfiguredOfferFn.Offer | undefined => {
	const product = Object.hasOwn(definitions, license) ? definitions[license] : undefined;
	if (product === undefined || !product.active) return undefined;
	const regular = product.prices[currency];
	if (regular === undefined) return undefined;
	const discount = product.discount === null ? null : product.discounts[product.discount];
	if (discount === undefined) return undefined;
	return {
		license,
		name: product.name,
		stage: product.stage,
		currency,
		regular,
		amount: readPriceAmountFn(
			{
				amount: regular,
			},
			discount,
		),
		discount:
			discount === null
				? null
				: {
						name: discount.name,
						percent: discount.percent,
					},
	};
};
