import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { requestHostedLoginFx } from "~/authentication/fx/requestHostedLoginFx";
import { UnknownAccountError } from "~/authentication/error/UnknownAccountError";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
export const authLoginFn = createServerFn({
	method: "POST",
})
	.validator(LoginRequestSchema)
	.middleware([
		cloudAccountMiddleware,
	])
	.handler(async ({ data, context: { cloud, request } }) => {
		if (!cloud.databaseConfigured)
			throw new Response("Authentication is currently unavailable.", {
				status: 503,
			});
		const result = await cloudRuntime.runPromise(
			requestHostedLoginFx({
				auth: cloud.auth,
				database: cloud.database,
				input: data,
				myOrigin: cloud.origin,
				apiOrigin: cloud.origin,
				signal: request.signal,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure") {
			const unknown = result.failure instanceof UnknownAccountError;
			return Response.json(
				{
					error: unknown
						? "No account exists for this email."
						: "Authentication is currently unavailable.",
				},
				{
					status: unknown ? 404 : 503,
				},
			);
		}
		return Response.json({
			sent: true,
		});
	});
