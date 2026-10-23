import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { cloudHostMiddleware } from "~/application-backend/middleware/cloudHostMiddleware";
/** Public account entry admits origin and Auth availability without requiring a signed-in user. */
export const cloudAccountMiddleware = createMiddleware()
	.middleware([
		cloudHostMiddleware,
	])
	.server(async ({ request, context: { cloudHost }, next: nextFn }) => {
		const cloud = await cloudHost.runPromiseFn(CloudBackend);
		setResponseHeader("Cache-Control", "no-store");
		setResponseHeader("Referrer-Policy", "no-referrer");
		const origin = request.headers.get("origin");
		if (
			(origin !== null && origin !== cloud.origin) ||
			(request.method === "POST" && origin === null)
		)
			throw new Response("Account request origin is not allowed.", {
				status: 403,
			});
		if (!cloud.auth.configured)
			throw new Response("Authentication is currently unavailable.", {
				status: 503,
			});
		return nextFn({
			context: {
				cloud,
				request,
			},
		});
	});
