import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";

export const readPendingPurchaseContractsFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudUserRequestMiddleware,
	])
	.handler(async ({ context: { cloud, cloudHost, session, request } }) => {
		const result = await cloudHost.runPromiseFn(
			cloud.contracts.pendingFx(session.user.id).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Purchase confirmations are unavailable. Please try again.", {
				status: 503,
			});
		return result.success;
	});
