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
						const destination =
							new URL(request.url).searchParams.get("return") ?? undefined;
						return cloudRuntime.runPromise(
							cloud.auth.callbackFx({
								request,
								path: "/api/registration/callback",
								successUrl: new URL(
									router.buildLocation({
										to: "/register/finish",
										search: {
											return: destination,
										},
									}).href,
									cloud.origin,
								).href,
								errorUrl: new URL(
									router.buildLocation({
										to: "/register/link-expired",
										search: {
											return: destination,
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
