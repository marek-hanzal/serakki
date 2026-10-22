import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { CheckoutRequestSchema } from "~/stripe/schema/CheckoutRequestSchema";
import { StripeError } from "~/stripe/error/StripeError";
/** Account admission owns Customer identity; the trusted deployment offer owns its Price. */
export const stripeCheckoutFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.validator(CheckoutRequestSchema)
	.handler(async ({ data, context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("Cloud Checkout is unavailable.", {
				status: 503,
			});
		const { cloud, session, request } = applicationRequest;
		const result = await cloudRuntime.runPromise(
			Effect.gen(function* () {
				const mapping = yield* Effect.tryPromise(() =>
					cloud.database
						.selectFrom("stripe")
						.select("customer")
						.where("user", "=", session.user.id)
						.executeTakeFirstOrThrow(),
				);
				return yield* cloud.checkout.createFx(mapping.customer, data);
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure") {
			if (
				result.failure instanceof StripeError &&
				result.failure.reason === "country-unavailable"
			)
				throw new Response("Purchases are unavailable for this billing country.", {
					status: 422,
				});
			if (
				result.failure instanceof StripeError &&
				result.failure.reason === "product-unavailable"
			)
				throw new Response("This product is currently unavailable.", {
					status: 409,
				});
			throw new Response("Checkout is unavailable. Please try again.", {
				status: 503,
			});
		}
		return result.success;
	});
