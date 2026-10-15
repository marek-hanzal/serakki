import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";

export const Route = createFileRoute("/api/auth/callback")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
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
						const successUrl = await cloudRuntime.runPromise(
							resolveAuthReturnFx({
								value: new URL(request.url).searchParams.get("return") ?? undefined,
								origins: [
									cloud.origin,
								],
								fallback: new URL(
									HostedAccountRouter.buildLocation({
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
									HostedAccountRouter.buildLocation({
										to: "/login",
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
