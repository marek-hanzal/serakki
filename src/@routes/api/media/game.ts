import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { GameMediaHandler } from "~/resource-delivery/server/GameMediaHandler";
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
			GET: ({ request }) => GameMediaHandler(request),
			HEAD: ({ request }) => GameMediaHandler(request),
		},
	},
});
