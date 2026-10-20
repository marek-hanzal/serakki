import { createMiddleware } from "@tanstack/react-start";
import { applicationRateLimitMiddleware } from "~/application-backend/middleware/applicationRateLimitMiddleware";
/** The same client capability supplies early rejection and the runner's atomic permit recheck. */
export const applicationRequestMiddleware = createMiddleware()
	.middleware([
		applicationRateLimitMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		if (
			admitted.type === "local" &&
			!admitted.local.clients.isActiveFn(
				admitted.request.headers.get("x-serakki-client") ?? "",
			)
		)
			throw new Response("This application session was replaced.", {
				status: 410,
			});
		return nextFn();
	});
