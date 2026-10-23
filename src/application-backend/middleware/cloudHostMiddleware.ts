import { createMiddleware } from "@tanstack/react-start";
import type {} from "~/application-backend/type/ServerRequestContext";

/** Cloud-only entrypoints reject the native host before acquiring its cloud runtime. */
export const cloudHostMiddleware = createMiddleware().server(({ context, next: nextFn }) => {
	const host = context?.serverHost;
	if (host?.type !== "cloud")
		throw new Response(null, {
			status: 404,
			headers: {
				"Cache-Control": "no-store",
				"Referrer-Policy": "no-referrer",
			},
		});
	return nextFn({
		context: {
			cloudHost: host.cloudHost,
		},
	});
});
