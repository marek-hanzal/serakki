import type { Effect } from "effect";
import type { StripeError } from "../error/StripeError";
import type { PurchasedProductSchema } from "../schema/PurchasedProductSchema";

/** Complete current Products and granted Features, independent of the public catalogue. */
export interface StripeEntitlementSource {
	readonly readFx: (
		customer: string,
	) => Effect.Effect<readonly PurchasedProductSchema.Type[], StripeError>;
	/** Resolves identity only; entitlement evaluation still starts after the SQL Customer lock. */
	readonly readPaymentCustomerFx: (reference: {
		readonly object: "charge" | "payment_intent";
		readonly id: string;
	}) => Effect.Effect<string | null, StripeError>;
}
