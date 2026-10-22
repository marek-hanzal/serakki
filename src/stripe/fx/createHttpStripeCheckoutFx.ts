import { Effect } from "effect";
import { match } from "ts-pattern";
import { stripeCheckoutFn } from "~/stripe/serverfn/stripeCheckoutFn";
import { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import { type CheckoutRequestSchema } from "~/stripe/schema/CheckoutRequestSchema";
import { StripeError } from "~/stripe/error/StripeError";
export const createHttpStripeCheckoutFx = Effect.fn("createHttpStripeCheckoutFx")(function* (
	fetchFn: typeof fetch,
	input: CheckoutRequestSchema.Type,
) {
	const requestController = new AbortController();
	return yield* Effect.tryPromise({
		try: async () => {
			const value = await stripeCheckoutFn({
				data: input,
				fetch: fetchFn,
				signal: AbortSignal.any([
					requestController.signal,
					AbortSignal.timeout(20_000),
				]),
			}).catch((cause: unknown) => {
				if (cause instanceof Response) return cause;
				throw cause;
			});
			if (value instanceof Response) {
				throw new StripeError({
					reason: match(value.status)
						.with(409, () => "product-unavailable" as const)
						.with(422, () => "country-unavailable" as const)
						.otherwise(() => "unavailable" as const),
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
	}).pipe(
		// Transfer cleanup must not replace the HTTP rejection or interrupt successful decoding.
		Effect.ensuring(Effect.sync(() => requestController.abort())),
	);
});
