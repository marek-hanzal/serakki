import type { Effect } from "effect";
import type { StripeError } from "../error/StripeError";
import type { CheckoutRequestSchema } from "../schema/CheckoutRequestSchema";
import type { CheckoutSchema } from "../schema/CheckoutSchema";

export interface StripeCheckout {
	readonly createFx: (
		customer: string,
		request: CheckoutRequestSchema.Type,
	) => Effect.Effect<CheckoutSchema.Type, StripeError>;
}
