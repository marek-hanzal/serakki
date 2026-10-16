import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { claimLicenseFx } from "~/license/fx/claimLicenseFx";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { BackendRequest } from "~/application-backend/service/ApplicationBackend";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
import { readUserLicenseGrantsFx } from "~/license/fx/readUserLicenseGrantsFx";

const LicenseClaimRequestSchema = z.strictObject({
	license: IdSchema,
});

export const userLicensesFn = createServerFn({
	method: "GET",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(async ({ context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("A cloud account is required.", {
				status: 503,
			});
		const { cloud } = applicationRequest;
		return runApplicationBackendFn(
			applicationRequest,
			Effect.gen(function* () {
				const { user } = yield* BackendRequest;
				if (user === undefined)
					return yield* Effect.fail(new Error("A cloud account is required."));
				return yield* readUserLicenseGrantsFx({
					database: cloud.database,
					user: user.id,
				});
			}),
		);
	});

/** The live session supplies identity; the caller selects only an existing resource. */
export const licenseClaimFn = createServerFn({
	method: "POST",
})
	.validator(LicenseClaimRequestSchema)
	.middleware([
		cloudUserRequestMiddleware,
	])
	.handler(async ({ data, context: { cloud, user, request } }) => {
		if (!cloud.databaseConfigured)
			throw new Response("License claims are unavailable.", {
				status: 503,
			});
		const result = await cloudRuntime.runPromise(
			claimLicenseFx({
				database: cloud.database,
				user: user.id,
				license: data.license,
			}).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("License claim could not be completed.", {
				status: 503,
			});
		return result.success;
	});
