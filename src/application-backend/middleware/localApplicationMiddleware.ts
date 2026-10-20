import { createMiddleware } from "@tanstack/react-start";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";

/** Native-only functions retain truthful filesystem requirements after admission. */
export const localApplicationMiddleware = createMiddleware()
	.middleware([
		applicationRequestMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		if (admitted.type !== "local")
			throw new Response("Native application capability is unavailable.", {
				status: 503,
			});
		return nextFn({
			context: {
				localRequest: admitted,
			},
		});
	});
