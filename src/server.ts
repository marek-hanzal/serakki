import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { Effect } from "effect";
import { readLocalBackendFx } from "~/application-backend/layer/LocalLayer";
import { readBoundedCloudRequestFx } from "~/application-backend/fx/readBoundedCloudRequestFx";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";

const handleStartFn = createStartHandler(defaultStreamHandler);

const readRouteGroupFn = (pathname: string): string => {
	if (pathname.startsWith("/_server")) return "/_server/*";
	if (pathname.startsWith("/api/my/")) return "/api/my/*";
	if (pathname.startsWith("/api/auth/")) return "/api/auth/*";
	if (pathname.startsWith("/api/registration/")) return "/api/registration/*";
	if (pathname === "/login" || pathname === "/register" || pathname === "/health")
		return pathname;
	return "other";
};
/** Start owns both typed RPC and concrete protocol routes. Host capabilities never depend on the requested URL. */
export default createServerEntry({
	fetch: async (request, options) => {
		if (Effect.runSync(readLocalBackendFx) !== undefined)
			return handleStartFn(request, options);
		const result = await Effect.runPromise(
			Effect.useSpan("cloud.request", (span) =>
				measureCloudOperationFx(
					"http.response",
					Effect.gen(function* () {
						const admitted = yield* readBoundedCloudRequestFx({
							request,
							maxBytes: 16 * 1_024 * 1_024,
						}).pipe(Effect.result);
						if (admitted._tag === "Failure")
							return new Response(admitted.failure.message, {
								status: admitted.failure.reason === "limit" ? 413 : 400,
								headers: {
									"Cache-Control": "no-store",
									"Referrer-Policy": "no-referrer",
								},
							});
						return yield* Effect.tryPromise({
							try: async () => {
								const context = {
									...options?.context,
									cloudRequestId: span.traceId,
								};
								return handleStartFn(admitted.success, {
									...options,
									context,
								});
							},
							catch: (cause) => cause,
						});
					}),
					{
						requestId: span.traceId,
						environment: process.env.APP_ENV,
						method: request.method,
						route: readRouteGroupFn(new URL(request.url).pathname),
					},
				),
			).pipe(Effect.result),
		);
		if (result._tag === "Failure") throw result.failure;
		return result.success;
	},
});
