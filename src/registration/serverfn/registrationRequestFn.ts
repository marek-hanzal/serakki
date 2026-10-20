import { match } from "ts-pattern";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { requestHostedRegistrationFx } from "~/registration/fx/requestHostedRegistrationFx";
export const registrationRequestFn = createServerFn({
	method: "POST",
})
	.middleware([
		cloudAccountMiddleware,
	])
	.validator(RegistrationRequestSchema)
	.handler(async ({ data, context: { cloud, request } }) => {
		const result = await cloudRuntime.runPromise(
			requestHostedRegistrationFx({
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
		const response = result.success;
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
