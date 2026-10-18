import { z } from "zod";
import { PriceSchema } from "./PriceSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** The admitted deployment catalogue selects the exact Product, Price and automatic Coupon. */
export const CheckoutRequestSchema = z.strictObject({
	license: IdSchema,
	currency: PriceSchema.shape.currency,
	attempt: z.uuid(),
});

export type CheckoutRequestSchema = typeof CheckoutRequestSchema;
export namespace CheckoutRequestSchema {
	export type Type = z.infer<CheckoutRequestSchema>;
}
