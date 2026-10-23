import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";

/** Exact owner admission precedes private object lookup and every renewed signed download. */
export const downloadPurchaseContractFn = createServerFn({
	method: "POST",
})
	.middleware([
		cloudUserRequestMiddleware,
	])
	.validator(
		z.strictObject({
			id: IdSchema,
		}),
	)
	.handler(async ({ data, context: { cloud, cloudHost, session, request } }) => {
		const result = await cloudHost.runPromiseFn(
			cloud.contracts.downloadFx(session.user.id, data.id).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response(
				"This purchase confirmation cannot be downloaded. Please try again or contact support@serakki.dev.",
				{
					status: 503,
				},
			);
		return result.success;
	});
