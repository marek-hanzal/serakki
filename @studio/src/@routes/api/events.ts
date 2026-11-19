import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { handleBackendEventsFn } from "~studio/application-backend/handler/handleBackendEventsFn";
export const Route = createFileRoute("/api/events")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "GET",
					},
				}),
			GET: ({ request }) => handleBackendEventsFn(request),
		},
	},
});
