import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleMcpRequestFn } from "~studio/authoring-mcp/handler/handleMcpRequestFn";
export const Route = createFileRoute("/api/board/screenshots/$image")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "GET",
					},
				}),
			GET: ({ request }) => handleMcpRequestFn(request),
		},
	},
});
