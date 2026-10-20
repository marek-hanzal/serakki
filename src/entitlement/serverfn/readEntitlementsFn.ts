import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
/** Reads only the admitted account's SQL projection; no browser input selects another account. */
export const readEntitlementsFn = createServerFn({
	method: "GET",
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
			cloud.readEntitlementsFx(session.user.id).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Your entitlements are unavailable.", {
				status: 503,
			});
		return result.success;
	});
