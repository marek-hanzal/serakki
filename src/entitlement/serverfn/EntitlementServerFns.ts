import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { requireEntitlementFx } from "../fx/requireEntitlementFx";
import { EntitlementError } from "../error/EntitlementError";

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

/** Reads only the admitted account's SQL projection; no browser input selects another account. */
export const readEntitlementsFn = createServerFn({
	method: "GET",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(async ({ context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("Entitlements are unavailable.", {
				status: 503,
			});
		const { cloud, session, request } = applicationRequest;
		const result = await cloudRuntime.runPromise(
			cloud.readEntitlementsFx(session.user.id).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Your entitlements are unavailable.", {
				status: 503,
			});
		return result.success;
	});

/** A bounded, authenticated reconciliation shares exactly the webhook's locked fresh Stripe read. */
export const syncEntitlementsFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(async ({ context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("Entitlements are unavailable.", {
				status: 503,
			});
		const { cloud, session, request } = applicationRequest;
		const result = await cloudRuntime.runPromise(
			cloud
				.syncEntitlementsFx(session.user.id)
				.pipe(Effect.andThen(cloud.readEntitlementsFx(session.user.id)), Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Your entitlements couldn’t be refreshed.", {
				status: 503,
			});
		return result.success;
	});
