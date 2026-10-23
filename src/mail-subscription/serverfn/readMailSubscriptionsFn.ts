import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";
import { readMailSubscriptionsFx } from "../fx/readMailSubscriptionsFx";

export const readMailSubscriptionsFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudUserRequestMiddleware,
	])
	.handler(async ({ context: { cloud, cloudHost, session, request } }) => {
		const result = await cloudHost.runPromiseFn(
			readMailSubscriptionsFx({
				database: cloud.database,
				user: session.user.id,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Email preferences are unavailable.", {
				status: 503,
			});
		return result.success;
	});
