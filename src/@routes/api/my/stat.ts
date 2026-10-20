import { createFileRoute } from "@tanstack/react-router";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { redirectUserFileFx } from "~/user-data/fx/redirectUserFileFx";

/** The explicit stat address retains HEAD signing after the CDN converts an origin request to GET. */
export const Route = createFileRoute("/api/my/stat")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				GET: {
					handler: ({ request, context: { user } }) =>
						cloudRuntime.runPromise(redirectUserFileFx(user.id, request, "stat"), {
							signal: request.signal,
						}),
				},
				HEAD: {
					handler: ({ request, context: { user } }) =>
						cloudRuntime.runPromise(redirectUserFileFx(user.id, request, "stat"), {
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
			}),
	},
});
