import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";
import { CheckoutRequestSchema } from "../schema/CheckoutRequestSchema";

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
		if (result._tag === "Failure")
			throw new Response("Checkout is unavailable. Please try again.", {
				status: 503,
			});
		return result.success;
	});

/** Only the admitted session can select a Customer; reading never creates one. */
export const stripeLicensesFn = createServerFn({
	method: "GET",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(async ({ context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("Cloud licenses are unavailable.", {
				status: 503,
			});
		const { cloud, session, request } = applicationRequest;
		const result = await cloudRuntime.runPromise(
			Effect.gen(function* () {
				const mapping = yield* measureCloudOperationFx(
					"database.stripe-customer",
					Effect.tryPromise(() =>
						cloud.database
							.selectFrom("stripe")
							.select("customer")
							.where("user", "=", session.user.id)
							.executeTakeFirst(),
					),
				);
				return mapping === undefined
					? []
					: yield* cloud.stripe.readLicensesFx(mapping.customer);
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Your licenses are unavailable.", {
				status: 503,
			});
		return result.success;
	});
