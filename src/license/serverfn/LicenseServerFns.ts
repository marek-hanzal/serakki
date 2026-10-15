import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { BackendRequest } from "~/application-backend/service/ApplicationBackend";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
import { readUserLicenseGrantsFx } from "~/license/fx/readUserLicenseGrantsFx";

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
