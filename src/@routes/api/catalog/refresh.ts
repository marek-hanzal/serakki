import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";

/** Global publication uses current Root membership and server-configured sources only. */
export const Route = createFileRoute("/api/catalog/refresh")({
	server: {
		middleware: [
			cloudUserRequestMiddleware,
		],
		handlers: ({ createHandlers }) =>
			createHandlers({
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "POST",
						},
					}),
				POST: {
					handler: async ({ request, context: { cloud, user } }) => {
						const result = await cloudRuntime.runPromise(
							readUserRolesFx({
								database: cloud.database,
								user: user.id,
							}).pipe(
								Effect.flatMap((roles) =>
									roles.includes("root")
										? cloud.refreshPackCatalogFx
										: Effect.fail(
												new Response("Root role is required.", {
													status: 403,
												}),
											),
								),
								Effect.result,
							),
							{
								signal: request.signal,
							},
						);
						if (result._tag === "Failure")
							return result.failure instanceof Response
								? result.failure
								: new Response("Catalog refresh is unavailable.", {
										status: 503,
									});
						return Response.json(
							{
								urls: result.success,
							},
							{
								headers: {
									"X-Content-Type-Options": "nosniff",
								},
							},
						);
					},
				},
			}),
	},
});
