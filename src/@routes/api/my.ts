import { createFileRoute } from "@tanstack/react-router";
import { cloudUserRequestMiddleware } from "~/authentication/middleware/cloudUserRequestMiddleware";

/** Account API children inherit one live session and its exact user identity. */
export const Route = createFileRoute("/api/my")({
	server: {
		middleware: [
			cloudUserRequestMiddleware,
		],
		handlers: {
			ANY: () =>
				new Response(null, {
					status: 404,
				}),
		},
	},
});
