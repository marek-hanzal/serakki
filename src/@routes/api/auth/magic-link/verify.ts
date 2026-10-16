import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";

/** Only native token verification is public; product ServerFns own link requests and account settlement. */
export const Route = createFileRoute("/api/auth/magic-link/verify")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				HEAD: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET",
							"Cache-Control": "no-store",
							"Referrer-Policy": "no-referrer",
						},
					}),
				GET: {
					middleware: [
						cloudAccountMiddleware,
					],
					handler: async ({ request, context: { cloud } }) => {
						const result = await cloudRuntime.runPromise(
							cloud.auth.requestFx("magic-link/verify", request).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						const response =
							result._tag === "Success"
								? result.success
								: new Response("Authentication is currently unavailable.", {
										status: 503,
									});
						response.headers.set("Cache-Control", "no-store");
						response.headers.set("Referrer-Policy", "no-referrer");
						return response;
					},
				},
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET",
							"Cache-Control": "no-store",
							"Referrer-Policy": "no-referrer",
						},
					}),
			}),
	},
});
