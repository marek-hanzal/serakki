import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
export const Route = createFileRoute("/.well-known/$")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 404,
				}),
		},
	},
});
