import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";
import { PurchaseContractAcknowledgmentSchema } from "../schema/PurchaseContractAcknowledgmentSchema";

/** Acknowledge availability of the exact copy, without claiming it was read or downloaded. */
export const acknowledgePurchaseContractFn = createServerFn({
	method: "POST",
})
	.middleware([
		cloudUserRequestMiddleware,
	])
	.validator(PurchaseContractAcknowledgmentSchema)
	.handler(async ({ data, context: { cloud, session, request } }) => {
		const result = await cloudRuntime.runPromise(
			cloud.contracts.acknowledgeFx(session.user.id, data).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response(
				"Purchase confirmation could not be acknowledged. Please try again.",
				{
					status: result.failure.reason === "document" ? 409 : 503,
				},
			);
		return null;
	});
