import { readPriceAmountFn } from "~/stripe/fn/readPriceAmountFn";
import { ProductSchema } from "~/stripe/schema/ProductSchema";
import { configuredOfferDefinitions } from "~/stripe/config/configuredOfferDefinitions";
export namespace readConfiguredOfferFn {
	export interface Offer {
		readonly license: string;
		readonly name: string;
		/** Regular and final amounts are integer cents, using Checkout's discount rounding. */
		readonly regular: number;
		readonly amount: number;
		readonly discount: Omit<NonNullable<ProductSchema.Type["discount"]>, "id"> | null;
	}
}

/** Compiled presentation of authored pricing; Checkout separately admits the applied server offer. */
export const readConfiguredOfferFn = (license: string): readConfiguredOfferFn.Offer | undefined => {
	const product = Object.hasOwn(configuredOfferDefinitions, license)
		? configuredOfferDefinitions[license]
		: undefined;
	if (product === undefined || !product.active) return undefined;
	const regular = product.price;
	if (regular === null) return undefined;
	const discount = product.discount === null ? null : product.discounts[product.discount];
	if (discount === undefined) return undefined;
	return {
		license,
		name: product.name,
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
