import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";

export const stripeCatalogFn = createServerFn({
	method: "GET",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(async ({ context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("The cloud catalog is unavailable.", {
				status: 503,
			});
		const result = await cloudRuntime.runPromise(
			applicationRequest.cloud.stripe.readCatalogFx().pipe(Effect.result),
			{
				signal: applicationRequest.request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("The product catalog is unavailable.", {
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
