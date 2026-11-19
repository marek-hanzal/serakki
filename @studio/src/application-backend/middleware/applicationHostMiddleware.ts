import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import type {} from "~studio/application-backend/type/ServerRequestContext";

export const applicationHostMiddleware = createMiddleware().server(
	({ request, context, next: nextFn }) => {
		setResponseHeader("Cache-Control", "no-store");
		setResponseHeader("Referrer-Policy", "no-referrer");
		const host = context?.serverHost;
		if (host === undefined)
			throw new Response("Application host is unavailable.", {
				status: 503,
			});
		if (host.local === undefined)
			throw new Response("Native application is starting or retiring.", {
				status: 503,
			});
		return nextFn({
			context: {
				localRequest: {
					local: host.local,
					request,
				},
			},
		});
	},
);
