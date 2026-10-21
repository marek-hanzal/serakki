import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleStudioMediaFn } from "~/resource-delivery/handler/handleStudioMediaFn";
import { applicationRateLimitMiddleware } from "~/application-backend/middleware/applicationRateLimitMiddleware";
export const Route = createFileRoute("/api/media/studio")({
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
			GET: ({ request, context }) => handleStudioMediaFn(request, context.applicationRequest),
			HEAD: ({ request, context }) =>
				handleStudioMediaFn(request, context.applicationRequest),
		},
	},
});
