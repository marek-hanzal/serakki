import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";

export const Route = createFileRoute("/api/registration/callback")({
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
						return cloudRuntime.runPromise(
							cloud.auth.callbackFx({
								request,
								path: "/api/registration/callback",
								successUrl: new URL(
									HostedAccountRouter.buildLocation({
										to: "/register",
										search: {
											complete: 1,
										},
									}).href,
									cloud.origin,
								).href,
								errorUrl: new URL(
									HostedAccountRouter.buildLocation({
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
