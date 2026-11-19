import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { Effect } from "effect";
import { handleLocalBoardRequestFx } from "~studio/studio-command/fx/handleLocalBoardRequestFx";

export const Route = createFileRoute("/api/studio/board")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 405,
					headers: {
						Allow: "POST",
					},
				}),
			POST: ({ request }) => Effect.runPromise(handleLocalBoardRequestFx(request)),
		},
	},
});
