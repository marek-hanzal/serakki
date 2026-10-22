import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Verified native order facts; our checkout acknowledgment is retained in Stripe metadata, never inferred from payment. */
export const PurchaseContractOrderSchema = z.strictObject({
	id: IdSchema,
	customer: IdSchema,
	at: z.number().int().nonnegative(),
	email: z.email(),
	currency: z.string().regex(/^[a-z]{3}$/),
	subtotal: z.number().int().nonnegative(),
	discount: z.number().int().nonnegative(),
	tax: z.number().int().nonnegative(),
	total: z.number().int().nonnegative(),
	consent: z
		.enum([
			"accepted",
		])
		.nullable(),
	consentHash: z
		.string()
		.regex(/^[a-f0-9]{64}$/)
		.nullable(),
	documents: z.string().regex(/^[a-f0-9]{64}$/),
});
export type PurchaseContractOrderSchema = typeof PurchaseContractOrderSchema;
export namespace PurchaseContractOrderSchema {
	export type Type = z.infer<PurchaseContractOrderSchema>;
}
