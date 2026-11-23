import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleMcpRequestFn } from "~studio/authoring-mcp/handler/handleMcpRequestFn";
import { applicationHostMiddleware } from "~/server/middleware/applicationHostMiddleware";
export const Route = createFileRoute("/api/mcp")({
	server: {
		middleware: [
			applicationHostMiddleware,
		],
		handlers: {
			ANY: ({ request, context }) => handleMcpRequestFn(request, context.localRequest.local),
		},
	},
});
