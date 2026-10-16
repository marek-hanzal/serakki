import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { EditorMediaHandler } from "~/resource-delivery/server/EditorMediaHandler";
import { applicationRateLimitMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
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
			GET: ({ request, context }) => EditorMediaHandler(request, context.applicationRequest),
			HEAD: ({ request, context }) => EditorMediaHandler(request, context.applicationRequest),
		},
	},
});
