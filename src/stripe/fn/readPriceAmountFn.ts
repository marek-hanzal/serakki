import type { PriceSchema } from "../schema/PriceSchema";
import type { ProductSchema } from "../schema/ProductSchema";

/** Percentage Coupons round the discount to the currency's integer cents. */
export const readPriceAmountFn = (
	price: Pick<PriceSchema.Type, "amount">,
	discount: Pick<NonNullable<ProductSchema.Type["discount"]>, "percent"> | null,
): number => price.amount - Math.round((price.amount * (discount?.percent ?? 0)) / 100);
