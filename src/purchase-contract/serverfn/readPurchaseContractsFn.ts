import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";

/** Contract access requires the owning account, never an active game licence. */
export const readPurchaseContractsFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudUserRequestMiddleware,
	])
	.handler(async ({ context: { cloud, session, request } }) => {
		const result = await cloudRuntime.runPromise(
			cloud.contracts.listFx(session.user.id).pipe(Effect.result),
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
