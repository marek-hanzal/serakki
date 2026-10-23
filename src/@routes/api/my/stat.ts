import { createFileRoute } from "@tanstack/react-router";
import { redirectUserFileFx } from "~/user-data/fx/redirectUserFileFx";

/** The explicit stat address retains HEAD signing after the CDN converts an origin request to GET. */
export const Route = createFileRoute("/api/my/stat")({
	server: {
		handlers: ({ createHandlers }) => {
			const handlers = createHandlers({
				GET: {
					handler: ({ request, context: { user, cloudHost } }) =>
						cloudHost.runPromiseFn(redirectUserFileFx(user.id, request, "stat"), {
							signal: request.signal,
						}),
				},
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET, HEAD",
						},
					}),
			});
			return {
				...handlers,
				HEAD: handlers.GET,
			};
		},
	},
});
