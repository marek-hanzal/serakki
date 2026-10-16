import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { Effect } from "effect";
import { readLocalBackendFx } from "~/application-backend/layer/LocalLayer";
import { readBoundedCloudRequestFx } from "~/application-backend/fx/readBoundedCloudRequestFx";

const handleStartFn = createStartHandler(defaultStreamHandler);
/** Start owns both typed RPC and concrete protocol routes. Host capabilities never depend on the requested URL. */
export default createServerEntry({
	fetch: async (request, options) => {
		if (Effect.runSync(readLocalBackendFx) !== undefined)
			return handleStartFn(request, options);
		// Bunny sends HEAD to the origin as GET and overwrites this header at the edge.
		// Only restore GET to HEAD; a direct-origin caller cannot select a mutating method.
		const incoming =
			request.method === "GET" && request.headers.get("X-Serakki-Method") === "HEAD"
				? new Request(request, {
						method: "HEAD",
					})
				: request;
		const admitted = await Effect.runPromise(
			readBoundedCloudRequestFx({
				request: incoming,
				maxBytes: 16 * 1_024 * 1_024,
			}).pipe(Effect.result),
		);
		if (admitted._tag === "Failure")
			return new Response(admitted.failure.message, {
				status: admitted.failure.reason === "limit" ? 413 : 400,
				headers: {
					"Cache-Control": "no-store",
					"Referrer-Policy": "no-referrer",
				},
			});
		return handleStartFn(admitted.success, options);
	},
});
