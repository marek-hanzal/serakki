import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleMcpRequestFn } from "~studio/authoring-mcp/handler/handleMcpRequestFn";
export const Route = createFileRoute("/api/mcp")({
	server: {
		handlers: {
			ANY: ({ request }) => handleMcpRequestFn(request),
		},
	},
});
