import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";
import { readMailSubscriptionsFx } from "../fx/readMailSubscriptionsFx";

export const readMailSubscriptionsFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudUserRequestMiddleware,
	])
	.handler(async ({ context: { cloud, session, request } }) => {
		const result = await cloudRuntime.runPromise(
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
