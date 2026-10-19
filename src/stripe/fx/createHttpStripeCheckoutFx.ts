import { Effect } from "effect";
import { stripeCheckoutFn } from "../serverfn/StripeServerFns";
import { CheckoutSchema } from "../schema/CheckoutSchema";
import type { CheckoutRequestSchema } from "../schema/CheckoutRequestSchema";
import { StripeError } from "../error/StripeError";

export const createHttpStripeCheckoutFx = Effect.fn("createHttpStripeCheckoutFx")(
	(fetchFn: typeof fetch, input: CheckoutRequestSchema.Type) =>
		Effect.tryPromise({
			try: async (signal) => {
				const value = await stripeCheckoutFn({
					data: input,
					fetch: fetchFn,
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(20_000),
					]),
				}).catch((cause: unknown) => {
					if (cause instanceof Response) return cause;
					throw cause;
				});
				if (value instanceof Response) {
					await value.body?.cancel();
					throw new StripeError({
						reason: value.status === 409 ? "product-unavailable" : "unavailable",
					});
				}
				return CheckoutSchema.parse(value);
			},
			catch: (cause) =>
				cause instanceof StripeError
					? cause
					: new StripeError({
							reason: "unavailable",
						}),
		}),
);
