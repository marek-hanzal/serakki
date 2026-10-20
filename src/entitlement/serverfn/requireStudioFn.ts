import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { requireEntitlementFx } from "~/entitlement/fx/requireEntitlementFx";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
/** UI entry checks are supplementary; all storage and renewal endpoints admit independently. */
export const requireStudioFn = createServerFn({
	method: "GET",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(async ({ context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response(null, {
				status: 503,
			});
		const { cloud, session, request } = applicationRequest;
		const result = await cloudRuntime.runPromise(
			requireEntitlementFx(cloud.readEntitlementsFx(session.user.id), "studio").pipe(
				Effect.result,
			),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response(result.failure.message, {
				status:
					result.failure instanceof EntitlementError &&
					result.failure.reason === "forbidden"
						? 403
						: 503,
			});
		return null;
	});
