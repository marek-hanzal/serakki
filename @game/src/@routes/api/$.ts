import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

/** Unknown protocol addresses terminate here instead of entering a product document. */
export const Route = createFileRoute("/api/$")({
	server: {
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 404,
				}),
		},
	},
});
