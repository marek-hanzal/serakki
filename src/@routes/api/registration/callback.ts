import { createFileRoute } from "@tanstack/react-router";
import { getRouterInstance } from "@tanstack/react-start";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";

export const Route = createFileRoute("/api/registration/callback")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				// Start otherwise falls back to GET, which consumes the one-time verifier.
				HEAD: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET",
						},
					}),
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET",
						},
					}),
				GET: {
					middleware: [
						cloudAccountMiddleware,
					],
					handler: async ({ request, context: { cloud } }): Promise<Response> => {
						const router = await getRouterInstance();
						return cloudRuntime.runPromise(
							cloud.auth.callbackFx({
								request,
								path: "/api/registration/callback",
								successUrl: new URL(
									router.buildLocation({
										to: "/register",
										search: {
											complete: 1,
										},
									}).href,
									cloud.origin,
								).href,
								errorUrl: new URL(
									router.buildLocation({
										to: "/register",
										search: {
											error: "link",
										},
									}).href,
									cloud.origin,
								).href,
							}),
						);
					},
				},
			}),
	},
});
