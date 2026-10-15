import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleMcpRequestFn } from "~/authoring-mcp/server/handleMcpRequestFn";
export const Route = createFileRoute("/.well-known/$")({
	server: {
		handlers: {
			ANY: ({ request }) => handleMcpRequestFn(request),
		},
	},
});
