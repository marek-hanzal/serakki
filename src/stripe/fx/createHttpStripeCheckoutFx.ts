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
				});
				if (value instanceof Response) {
					await value.body?.cancel();
					throw new Error("Checkout failed.");
				}
				return CheckoutSchema.parse(value);
			},
			catch: () =>
				new StripeError({
					reason: "unavailable",
				}),
		}),
);
