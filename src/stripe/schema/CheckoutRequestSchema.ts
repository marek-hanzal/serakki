import { z } from "zod";
import { PriceSchema } from "./PriceSchema";

/** The first public acquisition flow sells only the explicitly free Mini edition. */
export const CheckoutRequestSchema = z.strictObject({
	license: z.literal("serakki-mini"),
	currency: PriceSchema.shape.currency,
	attempt: z.uuid(),
});

export type CheckoutRequestSchema = typeof CheckoutRequestSchema;
export namespace CheckoutRequestSchema {
	export type Type = z.infer<CheckoutRequestSchema>;
}
