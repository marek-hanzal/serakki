import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleStudioMediaFn } from "~/resource-delivery/handler/handleStudioMediaFn";
import { applicationHostMiddleware } from "~/application-backend/middleware/applicationHostMiddleware";
export const Route = createFileRoute("/api/media/studio")({
	server: {
		middleware: [
			applicationHostMiddleware,
		],
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "GET, HEAD",
					},
				}),
			GET: ({ request }) => handleStudioMediaFn(request),
			HEAD: ({ request }) => handleStudioMediaFn(request),
		},
	},
});
