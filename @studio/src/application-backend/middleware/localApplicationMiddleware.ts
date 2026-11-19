import { createMiddleware } from "@tanstack/react-start";
import { applicationHostMiddleware } from "~studio/application-backend/middleware/applicationHostMiddleware";

/** Reject replaced clients before the runner rechecks admission under its permit. */
export const localApplicationMiddleware = createMiddleware()
	.middleware([
		applicationHostMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const { local, request } = context.localRequest;
		if (!local.clients.isActiveFn(request.headers.get("x-serakki-client") ?? ""))
			throw new Response("This application session was replaced.", {
				status: 410,
			});
		return nextFn();
	});
