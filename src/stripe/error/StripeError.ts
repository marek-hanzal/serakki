import { Data } from "effect";

/** Provider responses and request causes can contain customer details or credentials. */
export class StripeError extends Data.TaggedError("StripeError")<{
	readonly reason:
		| "configuration"
		| "source"
		| "unavailable"
		| "product-unavailable"
		| "country-unavailable";
}> {
	override get message(): string {
		return "Stripe data is unavailable.";
	}
}
