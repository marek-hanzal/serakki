import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { Effect } from "effect";
import { importLocalCliRequestFx } from "~/resource-authoring/fx/importLocalCliRequestFx";
export const Route = createFileRoute("/api/editor/cli-import")({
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
