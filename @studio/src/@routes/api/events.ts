import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { Effect } from "effect";
import { handleBackendEventsFn } from "~/client/handler/handleBackendEventsFn";
import { readStudioLocalBackendFx } from "~studio/server/fx/readStudioLocalBackendFx";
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
			GET: ({ request }) =>
				handleBackendEventsFn(request, Effect.runSync(readStudioLocalBackendFx)),
		},
	},
});
