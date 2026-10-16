import { createFileRoute } from "@tanstack/react-router";
import { getRouterInstance } from "@tanstack/react-start";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";

export const Route = createFileRoute("/api/auth/callback")({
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
				GET: {
					middleware: [
						cloudAccountMiddleware,
					],
					handler: async ({ request, context: { cloud } }): Promise<Response> => {
						const router = await getRouterInstance();
						const successUrl = await cloudRuntime.runPromise(
							resolveAuthReturnFx({
								router,
								value: new URL(request.url).searchParams.get("return") ?? undefined,
								origins: [
									cloud.origin,
								],
								fallback: new URL(
									router.buildLocation({
										to: "/my/dashboard",
									}).href,
									cloud.origin,
								).href,
							}),
						);
						return cloudRuntime.runPromise(
							cloud.auth.callbackFx({
								request,
								path: "/api/auth/callback",
								successUrl,
								errorUrl: new URL(
									router.buildLocation({
										to: "/login/link-expired",
										search: {
											return: successUrl,
										},
									}).href,
									cloud.origin,
								).href,
							}),
						);
					},
				},
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET",
						},
					}),
			}),
	},
});
