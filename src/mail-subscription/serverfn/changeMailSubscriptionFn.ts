import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";
import { MailSubscriptionChangeSchema } from "../schema/MailSubscriptionChangeSchema";
import { changeMailSubscriptionFx } from "../fx/changeMailSubscriptionFx";

export const changeMailSubscriptionFn = createServerFn({
	method: "POST",
})
	.validator(MailSubscriptionChangeSchema)
	.middleware([
		cloudUserRequestMiddleware,
	])
	.handler(async ({ data, context: { cloud, cloudHost, session, request } }) => {
		const result = await cloudHost.runPromiseFn(
			changeMailSubscriptionFx({
				database: cloud.database,
				user: session.user.id,
				change: data,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Email preferences could not be saved.", {
				status: 503,
			});
		return result.success;
	});
