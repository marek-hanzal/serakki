import { z } from "zod";
import { match } from "ts-pattern";
import { createServerFn, createMiddleware, getRouterInstance } from "@tanstack/react-start";
import { getCookie, setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { serializeSetCookie } from "@neondatabase/auth/server";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import {
	cloudAccountMiddleware,
	cloudUserRequestMiddleware,
} from "~/authentication/middleware/cloudAccountMiddleware";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { requestHostedRegistrationFx } from "~/registration/fx/requestHostedRegistrationFx";
import { completeHostedRegistrationFx } from "~/registration/fx/completeHostedRegistrationFx";

export const registrationRequestFn = createServerFn({
	method: "POST",
})
	.middleware([
		cloudAccountMiddleware,
	])
	.validator(RegistrationRequestSchema)
	.handler(async ({ data, context: { cloud, request } }) => {
		const router = await getRouterInstance();
		const result = await cloudRuntime.runPromise(
			requestHostedRegistrationFx({
				router,
				auth: cloud.auth,
				database: cloud.database,
				acceptance: cloud.acceptance,
				input: data,
				myOrigin: cloud.origin,
				apiOrigin: cloud.origin,
				signal: request.signal,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			return Response.json(
				{
					error:
						result.failure.reason === "exists"
							? "Email is already registered."
							: "Registration could not be completed.",
				},
				{
					status: result.failure.reason === "exists" ? 409 : 503,
				},
			);
		const { receipt, response } = result.success;
		const cookies = response.headers.getSetCookie();
		if (response.ok)
			cookies.push(
				serializeSetCookie({
					name: "__Secure-serakki.registration",
					value: receipt,
					httpOnly: true,
					secure: true,
					sameSite: "lax",
					path: "/",
					maxAge: 1800,
				}),
			);
		if (cookies.length > 0) setResponseHeader("Set-Cookie", cookies);
		return Response.json(
			{
				sent: true,
			},
			{
				status: match(response)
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

const RegistrationCompletionRequestSchema = z.strictObject({}).optional();
// Start serializes native validator failures using the current response status. Restore200
// only after this exact input passed validation, before live-session admission begins.
const registrationCompletionStatusMiddleware = createMiddleware({
	type: "function",
}).server(({ next: nextFn }) => {
	setResponseStatus(400);
	return nextFn();
});
const registrationCompletionInputMiddleware = createMiddleware({
	type: "function",
})
	.validator(RegistrationCompletionRequestSchema)
	.server(({ next: nextFn }) => {
		setResponseStatus(200);
		return nextFn();
	});

export const registrationCompleteFn = createServerFn({
	method: "POST",
})
	.middleware([
		registrationCompletionStatusMiddleware,
		registrationCompletionInputMiddleware,
		cloudUserRequestMiddleware,
	])
	.handler(async ({ context: { cloud, request, session } }) => {
		if (!cloud.databaseConfigured)
			throw new Response("Registration persistence is unavailable.", {
				status: 503,
			});
		const result = await cloudRuntime.runPromise(
			completeHostedRegistrationFx({
				database: cloud.database,
				session,
				acceptance: cloud.acceptance,
				receipt: getCookie("__Secure-serakki.registration"),
				customer: cloud.customer,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		const cookies = result._tag === "Success" ? result.success.cookies : result.failure.cookies;
		if (cookies.length > 0)
			setResponseHeader("Set-Cookie", [
				...cookies,
			]);
		if (result._tag === "Failure")
			throw new Response("Account setup could not be completed.", {
				status: result.failure.reason === "unavailable" ? 503 : 401,
			});
		return result.success.user;
	});
