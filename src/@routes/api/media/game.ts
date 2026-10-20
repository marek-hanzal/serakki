import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleGameMediaFn } from "~/resource-delivery/handler/handleGameMediaFn";
export const Route = createFileRoute("/api/media/game")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "GET, HEAD",
					},
				}),
			GET: ({ request }) => handleGameMediaFn(request),
			HEAD: ({ request }) => handleGameMediaFn(request),
		},
	},
});
