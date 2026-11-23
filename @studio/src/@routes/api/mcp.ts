import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { applicationHostMiddleware } from "~/server/middleware/applicationHostMiddleware";
export const Route = createFileRoute("/api/mcp")({
	server: {
		middleware: [
			applicationHostMiddleware,
		],
		handlers: {
			ANY: ({ request, context }) =>
				context.localRequest.local.mcpBackend.ownership.fetchFn(request),
		},
	},
});
