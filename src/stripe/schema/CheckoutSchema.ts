import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Only Stripe's hosted checkout origin may receive the authenticated browser. */
export const CheckoutSchema = z.strictObject({
	id: IdSchema,
	url: z.url().refine((value) => new URL(value).origin === "https://checkout.stripe.com"),
});

export type CheckoutSchema = typeof CheckoutSchema;
export namespace CheckoutSchema {
	export type Type = z.infer<CheckoutSchema>;
}
