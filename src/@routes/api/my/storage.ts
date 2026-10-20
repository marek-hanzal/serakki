import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { UserDataCdn } from "~/user-data/service/UserDataCdn";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { requireEntitlementFx } from "~/entitlement/fx/requireEntitlementFx";
import { EntitlementError } from "~/entitlement/error/EntitlementError";

/** Native route admission owns account identity; the request selects no directory. */
export const Route = createFileRoute("/api/my/storage")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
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
					handler: async ({ request, context: { user } }) => {
						const result = await cloudRuntime.runPromise(
							Effect.gen(function* () {
								const cloud = yield* CloudBackend;
								yield* requireEntitlementFx(
									cloud.readEntitlementsFx(user.id),
									"studio",
								);
								return yield* Effect.flatMap(UserDataCdn, (cdn) =>
									cdn.issueAccessFx(user.id),
								);
							}).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						if (result._tag === "Failure")
							return new Response("User data access is unavailable.", {
								status:
									result.failure instanceof EntitlementError &&
									result.failure.reason === "forbidden"
										? 403
										: 503,
							});
						return Response.json(result.success, {
							headers: {
								"X-Content-Type-Options": "nosniff",
							},
						});
					},
				},
			}),
	},
});
