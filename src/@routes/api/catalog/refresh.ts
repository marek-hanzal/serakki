import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { cloudHostMiddleware } from "~/application-backend/middleware/cloudHostMiddleware";
import { consumePackCatalogRefreshLimitFx } from "~/pack-catalog/fx/consumePackCatalogRefreshLimitFx";
import { packCatalogRefreshIntervalSeconds } from "~/pack-catalog/constant/packCatalogRefreshIntervalSeconds";

const responseHeaders = {
	"Cache-Control": "no-store",
	"Referrer-Policy": "no-referrer",
	"X-Content-Type-Options": "nosniff",
};

/** Anonymous requests share one persisted refresh budget; the request selects no source or account. */
export const Route = createFileRoute("/api/catalog/refresh")({
	server: {
		middleware: [
			cloudHostMiddleware,
		],
		handlers: ({ createHandlers }) =>
			createHandlers({
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							...responseHeaders,
							Allow: "POST",
						},
					}),
				POST: {
					handler: async ({ request, context: { cloudHost } }) => {
						const result = await cloudHost.runPromiseFn(
							Effect.gen(function* () {
								const cloud = yield* CloudBackend;
								if (!cloud.databaseConfigured)
									return yield* Effect.fail(
										new Error("Request admission is unavailable."),
									);
								const allowed = yield* consumePackCatalogRefreshLimitFx(
									cloud.database,
								);
								if (!allowed)
									return yield* Effect.fail(
										new Response("Too many catalog refresh requests.", {
											status: 429,
											headers: {
												...responseHeaders,
												"Retry-After": String(
													packCatalogRefreshIntervalSeconds,
												),
											},
										}),
									);
								return yield* cloud.refreshPackCatalogFx;
							}).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						if (result._tag === "Failure")
							return result.failure instanceof Response
								? result.failure
								: new Response("Catalog refresh is unavailable.", {
										status: 503,
										headers: responseHeaders,
									});
						return Response.json(
							{
								urls: result.success,
							},
							{
								headers: responseHeaders,
							},
						);
					},
				},
			}),
	},
});
