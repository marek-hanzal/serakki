import { z } from "zod";
import { Effect } from "effect";
import { createServerFn, getRouterInstance } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import {
	cloudAccountMiddleware,
	cloudSessionMiddleware,
	cloudDocumentSessionMiddleware,
} from "~/authentication/middleware/cloudAccountMiddleware";
import { requestHostedLoginFx } from "~/authentication/fx/requestHostedLoginFx";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";

export const authSessionFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudSessionMiddleware,
	])
	.handler(async ({ context: { cloud, request, user } }) => {
		await cloudRuntime.runPromise(admitCloudUserRequestFx(cloud, user), {
			signal: request.signal,
		});
		return user;
	});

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
		const router = await getRouterInstance();
		const result = await cloudRuntime.runPromise(
			requestHostedLoginFx({
				router,
				auth: cloud.auth,
				database: cloud.database,
				input: data,
				myOrigin: cloud.origin,
				apiOrigin: cloud.origin,
				origins: [
					cloud.origin,
				],
				signal: request.signal,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			return Response.json(
				{
					error: "Authentication is currently unavailable.",
				},
				{
					status: 503,
				},
			);
		const response = result.success;
		if (response !== undefined && response.headers.getSetCookie().length > 0)
			setResponseHeader("Set-Cookie", response.headers.getSetCookie());
		return Response.json({
			sent: true,
		});
	});

const LogoutRequestSchema = z.strictObject({}).optional();

export const authLogoutFn = createServerFn({
	method: "POST",
})
	.validator(LogoutRequestSchema)
	.middleware([
		cloudDocumentSessionMiddleware,
	])
	.handler(async ({ context: { cloud, request } }) => {
		const response = await cloudRuntime.runPromise(
			cloud.auth.requestFx(
				"sign-out",
				new Request(new URL("/api/auth/logout", cloud.origin), {
					method: "POST",
					headers: {
						Cookie: request.headers.get("cookie") ?? "",
						Origin: cloud.origin,
						"Content-Type": "application/json",
					},
					body: "{}",
					signal: request.signal,
				}),
			),
		);
		if (response.headers.getSetCookie().length > 0)
			setResponseHeader("Set-Cookie", response.headers.getSetCookie());
		if (!response.ok)
			throw new Response("Sign out could not be completed.", {
				status: 503,
			});
	});
