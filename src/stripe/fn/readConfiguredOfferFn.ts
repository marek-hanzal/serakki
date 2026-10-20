import { readPriceAmountFn } from "~/stripe/fn/readPriceAmountFn";
import { PriceSchema } from "~/stripe/schema/PriceSchema";
import { ProductSchema } from "~/stripe/schema/ProductSchema";
import { configuredOfferDefinitions } from "~/stripe/config/configuredOfferDefinitions";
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

/** Compiled presentation of authored pricing; Checkout separately admits the applied server offer. */
export const readConfiguredOfferFn = (
	license: string,
	currency: PriceSchema.Type["currency"] = "eur",
): readConfiguredOfferFn.Offer | undefined => {
	const product = Object.hasOwn(configuredOfferDefinitions, license)
		? configuredOfferDefinitions[license]
		: undefined;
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
