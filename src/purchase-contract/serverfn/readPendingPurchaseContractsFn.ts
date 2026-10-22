import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";

export const readPendingPurchaseContractsFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudUserRequestMiddleware,
	])
	.handler(async ({ context: { cloud, session, request } }) => {
		const result = await cloudRuntime.runPromise(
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
