import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleEditorMediaFn } from "~/resource-delivery/handler/handleEditorMediaFn";
import { applicationRateLimitMiddleware } from "~/application-backend/middleware/applicationRateLimitMiddleware";
export const Route = createFileRoute("/api/media/editor")({
	server: {
		middleware: [
			applicationRateLimitMiddleware,
		],
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "GET, HEAD",
					},
				}),
			GET: ({ request, context }) => handleEditorMediaFn(request, context.applicationRequest),
			HEAD: ({ request, context }) =>
				handleEditorMediaFn(request, context.applicationRequest),
		},
	},
});
