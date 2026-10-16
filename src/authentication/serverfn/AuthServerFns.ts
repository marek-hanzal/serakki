import { z } from "zod";
import { match } from "ts-pattern";
import { createServerFn, getRouterInstance } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import {
	cloudAccountMiddleware,
	cloudSessionMiddleware,
} from "~/authentication/middleware/cloudAccountMiddleware";
import { requestHostedLoginFx } from "~/authentication/fx/requestHostedLoginFx";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";

export const authSessionFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudSessionMiddleware,
	])
	.handler(({ context }) => context.user);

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
		const response = await cloudRuntime.runPromise(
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
			}),
		);
		if (response !== undefined && response.headers.getSetCookie().length > 0)
			setResponseHeader("Set-Cookie", response.headers.getSetCookie());
		return Response.json(
			{
				sent: true,
			},
			{
				status: match(response)
					.with(undefined, () => 200)
					.with(
						{
							ok: true,
						},
						() => 200,
					)
					.with(
						{
							status: 429,
						},
						() => 429,
					)
					.otherwise(() => 503),
			},
		);
	});

const LogoutRequestSchema = z.strictObject({}).optional();

export const authLogoutFn = createServerFn({
	method: "POST",
})
	.validator(LogoutRequestSchema)
	.middleware([
		cloudAccountMiddleware,
	])
	.handler(async ({ context: { cloud, request } }) => {
		const response = await cloudRuntime.runPromise(
			cloud.auth.proxyFx(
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
