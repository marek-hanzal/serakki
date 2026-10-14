import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { Effect } from "effect";

import { readApplicationApiHandlerFx } from "~/application-backend/http/ApplicationApiHandler";

export const Route = createFileRoute("/.well-known/$")({
	server: {
		handlers: {
			ANY: ({ request }) => {
				const handler = Effect.runSync(readApplicationApiHandlerFx);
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
