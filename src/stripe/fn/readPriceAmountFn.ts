import type { PriceSchema } from "../schema/PriceSchema";
import type { ProductSchema } from "../schema/ProductSchema";

/** Percentage Coupons round the discount to the currency's integer cents. */
export const readPriceAmountFn = (
	price: PriceSchema.Type,
	discount: ProductSchema.Type["discount"],
): number => price.amount - Math.round((price.amount * (discount?.percent ?? 0)) / 100);
