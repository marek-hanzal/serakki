import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { EditorMediaHandler } from "~/resource-delivery/server/EditorMediaHandler";
export const Route = createFileRoute("/api/media/editor")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "GET, HEAD",
					},
				}),
			GET: ({ request }) => EditorMediaHandler(request),
			HEAD: ({ request }) => EditorMediaHandler(request),
		},
	},
});
