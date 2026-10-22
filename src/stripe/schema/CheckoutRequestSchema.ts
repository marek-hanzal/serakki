import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** The admitted deployment catalogue selects the exact Product, Price and automatic Coupon. */
export const CheckoutRequestSchema = z.strictObject({
	license: IdSchema,
	attempt: z.uuid(),
	consent: z.string().max(1200).optional(),
});

export type CheckoutRequestSchema = typeof CheckoutRequestSchema;
export namespace CheckoutRequestSchema {
	export type Type = z.infer<CheckoutRequestSchema>;
}
