import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { Effect } from "effect";
import type { ServerRequest } from "srvx";
import { RequestBodyError } from "~/application-backend/error/RequestBodyError";
import { createCloudHostFx } from "~/application-backend/fx/createCloudHostFx";
import type { CloudHost } from "~/application-backend/type/CloudHost";
import type { ServerHost } from "~/application-backend/type/ServerHost";
import type { ServerRequestContext } from "~/application-backend/type/ServerRequestContext";
import { withBoundedCloudRequestFx } from "~/application-backend/fx/withBoundedCloudRequestFx";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";

const handleStartFn = createStartHandler(defaultStreamHandler);
let cloudHost: CloudHost | undefined;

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
	fetch: async (incoming: ServerRequest, options) => {
		// These HTTP methods cannot be represented by a Fetch Request.
		if (
			[
				"CONNECT",
				"TRACE",
				"TRACK",
			].includes(incoming.method)
		)
			return new Response("Method not allowed.", {
				status: 405,
			});
		// Nitro carries host identity on the outer request; _request has no such metadata.
		const serverHost = options?.context?.serverHost ?? incoming.context?.serverHost;
		// srvx's NodeRequest needs its native backing Request before SDKs can copy it.
		const request = incoming._request ?? incoming;
		// The native listener supplies this identity before backend installation and through close.
		if (serverHost?.type === "local")
			return handleStartFn(request, {
				...options,
				context: {
					...options?.context,
					serverHost,
				},
			});
		cloudHost ??= Effect.runSync(createCloudHostFx);
		const host: ServerHost = {
			type: "cloud",
			cloudHost,
		};
		const result = await Effect.runPromise(
			Effect.useSpan("cloud.request", (span) =>
				measureCloudOperationFx(
					"http.response",
					withBoundedCloudRequestFx({
						request,
						maxBytes: 16 * 1_024 * 1_024,
						handleRequestFn: async (incoming) => {
							const context = {
								...options?.context,
								cloudRequestId: span.traceId,
								serverHost: host,
							} satisfies ServerRequestContext;
							return handleStartFn(incoming, {
								...options,
								context,
							});
						},
					}).pipe(
						Effect.catch((cause) =>
							cause instanceof RequestBodyError
								? Effect.succeed(
										new Response(cause.message, {
											status: cause.reason === "limit" ? 413 : 400,
											headers: {
												"Cache-Control": "no-store",
												"Referrer-Policy": "no-referrer",
											},
										}),
									)
								: Effect.fail(cause),
						),
					),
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
