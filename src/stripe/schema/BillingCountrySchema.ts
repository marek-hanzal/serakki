import { z } from "zod";

/** Checkout country codes are compared with the deployment's admitted market policy. */
export const BillingCountrySchema = z.string().regex(/^[A-Z]{2}$/);

export type BillingCountrySchema = typeof BillingCountrySchema;
export namespace BillingCountrySchema {
	export type Type = z.infer<BillingCountrySchema>;
}
