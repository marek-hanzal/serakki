import { Effect } from "effect";
import { createServerFn, getRouterInstance } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { AccountOtpRequestSchema } from "~/authentication/schema/AccountOtpRequestSchema";
import { verifyHostedAccountOtpFx } from "~/authentication/fx/verifyHostedAccountOtpFx";
export const authVerifyOtpFn = createServerFn({
	method: "POST",
})
	.validator(AccountOtpRequestSchema)
	.middleware([
		cloudAccountMiddleware,
	])
	.handler(async ({ data, context: { cloud, request } }) => {
		const router = await getRouterInstance();
		const result = await cloudRuntime.runPromise(
			verifyHostedAccountOtpFx({
				auth: cloud.auth,
				database: cloud.database,
				router,
				origin: cloud.origin,
				input: data,
				signal: request.signal,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure" && result.failure.reason === "overcrowded")
			return Response.json(
				{
					error: "Registrations are currently closed.",
				},
				{
					status: 409,
				},
			);
		if (result._tag === "Failure" || result.success.response.status >= 500)
			return Response.json(
				{
					error: "Authentication is currently unavailable.",
				},
				{
					status: 503,
				},
			);
		const { response, destination } = result.success;
		if (!response.ok || destination === undefined)
			return Response.json(
				{
					error: "That code is invalid or expired. Request a new code if needed.",
				},
				{
					status: 400,
				},
			);
		// Native JSON includes the raw session token. Only cookies and our admitted destination cross HTTP.
		setResponseHeader("Set-Cookie", response.headers.getSetCookie());
		return Response.json({
			destination,
		});
	});
