import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
/** Public account entry admits origin and Auth availability without requiring a signed-in user. */
export const cloudAccountMiddleware = createMiddleware().server(
	async ({ request, next: nextFn }) => {
		const cloud = await cloudRuntime.runPromise(CloudBackend);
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
	},
);
