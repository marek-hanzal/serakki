import { z } from "zod";
import { createServerFn, createMiddleware } from "@tanstack/react-start";
import { setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";
import { completeHostedRegistrationFx } from "~/registration/fx/completeHostedRegistrationFx";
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
				customer: cloud.customer,
				welcome: cloud.welcome,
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
				status: 503,
			});
		return result.success.user;
	});
