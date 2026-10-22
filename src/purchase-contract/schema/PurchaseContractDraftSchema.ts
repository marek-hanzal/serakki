import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** The exact offer and checkbox text prepared before exposing a native Checkout. */
export const PurchaseContractDraftSchema = z.strictObject({
	customer: IdSchema,
	session: IdSchema,
	license: IdSchema,
	name: z.string().min(1),
	description: z.string(),
	subtotal: z.number().int().nonnegative(),
	discount: z.number().int().nonnegative(),
	promotion: z.string().nullable(),
	consent: z.string().nullable(),
	termsUrl: z.url(),
	licenseUrl: z.url(),
});
export type PurchaseContractDraftSchema = typeof PurchaseContractDraftSchema;
export namespace PurchaseContractDraftSchema {
	export type Type = z.infer<PurchaseContractDraftSchema>;
}
