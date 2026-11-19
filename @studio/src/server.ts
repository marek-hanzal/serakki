import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import type { ServerRequest } from "srvx";
import type {} from "~studio/application-backend/type/ServerRequestContext";

const handleStartFn = createStartHandler(defaultStreamHandler);
/** Preserve the listener's host identity when srvx unwraps the native Request. */
export default createServerEntry({
	fetch: (incoming: ServerRequest, options) => {
		if (
			[
				"CONNECT",
				"TRACE",
				"TRACK",
			].includes(incoming.method)
		)
			return Promise.resolve(
				new Response("Method not allowed.", {
					status: 405,
				}),
			);
		const serverHost = options?.context?.serverHost ?? incoming.context?.serverHost;
		return handleStartFn(incoming._request ?? incoming, {
			...options,
			context: {
				...options?.context,
				serverHost,
			},
		});
	},
});
