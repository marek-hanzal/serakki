import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleGameMediaFn } from "~/resource-delivery/handler/handleGameMediaFn";
import { applicationHostMiddleware } from "~/server/middleware/applicationHostMiddleware";
export const Route = createFileRoute("/api/media/game")({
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
			GET: ({ request, context }) => handleGameMediaFn(request, context.localRequest.local),
			HEAD: ({ request, context }) => handleGameMediaFn(request, context.localRequest.local),
		},
	},
});
