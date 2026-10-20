import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
/** A bounded, authenticated reconciliation shares exactly the webhook's locked fresh Stripe read. */
export const syncEntitlementsFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(async ({ context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("Entitlements are unavailable.", {
				status: 503,
			});
		const { cloud, session, request } = applicationRequest;
		const result = await cloudRuntime.runPromise(
			cloud
				.syncEntitlementsFx(session.user.id)
				.pipe(Effect.andThen(cloud.readEntitlementsFx(session.user.id)), Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Your entitlements couldn’t be refreshed.", {
				status: 503,
			});
		return result.success;
	});
