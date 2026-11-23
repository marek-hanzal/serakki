import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleBackendEventsFn } from "~/client/handler/handleBackendEventsFn";
import { applicationHostMiddleware } from "~/server/middleware/applicationHostMiddleware";
export const Route = createFileRoute("/api/events")({
	server: {
		middleware: [
			applicationHostMiddleware,
		],
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "GET",
					},
				}),
			GET: ({ request, context }) =>
				handleBackendEventsFn(request, context.localRequest.local),
		},
	},
});
