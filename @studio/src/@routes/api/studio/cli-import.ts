import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { Effect } from "effect";
import { importLocalCliRequestFx } from "~studio/resource-authoring/fx/importLocalCliRequestFx";
export const Route = createFileRoute("/api/studio/cli-import")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "POST",
					},
				}),
			POST: ({ request }) => Effect.runPromise(importLocalCliRequestFx(request)),
		},
	},
});
