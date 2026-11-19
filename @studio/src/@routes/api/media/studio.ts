import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleStudioMediaFn } from "~studio/resource-delivery/handler/handleStudioMediaFn";
import { applicationHostMiddleware } from "~studio/application-backend/middleware/applicationHostMiddleware";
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
			GET: ({ request, context }) => handleStudioMediaFn(request, context.localRequest.local),
			HEAD: ({ request, context }) =>
				handleStudioMediaFn(request, context.localRequest.local),
		},
	},
});
