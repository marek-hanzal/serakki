import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { Effect } from "effect";

import { readMcpApiHandlerFx } from "~/authoring-mcp/http/McpApiHandler";

export const Route = createFileRoute("/.well-known/$")({
	server: {
		handlers: {
			ANY: ({ request }) => {
				const handler = Effect.runSync(readMcpApiHandlerFx);
				return (
					handler?.fetchFn(request) ??
					new Response("Not found", {
						status: 404,
					})
				);
			},
		},
	},
});
