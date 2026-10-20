import { Effect } from "effect";
import { stripeCheckoutFn } from "~/stripe/serverfn/stripeCheckoutFn";
import { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import { type CheckoutRequestSchema } from "~/stripe/schema/CheckoutRequestSchema";
import { StripeError } from "~/stripe/error/StripeError";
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
