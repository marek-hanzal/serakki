import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Account-bound transient Checkout credentials never enter public catalogue or SSR data. */
export const CheckoutSchema = z.strictObject({
	id: IdSchema,
	clientSecret: z.string().min(1),
	publicKey: z.string().regex(/^pk_(test|live)_[A-Za-z0-9]+$/),
	ui: z.enum([
		"elements",
		"embedded_page",
	]),
});

export type CheckoutSchema = typeof CheckoutSchema;
export namespace CheckoutSchema {
	export type Type = z.infer<CheckoutSchema>;
}
