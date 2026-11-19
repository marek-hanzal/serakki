import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { handleResourceReplaceFn } from "~studio/resource-authoring/handler/handleResourceReplaceFn";

export const Route = createFileRoute("/api/studio/resources/replace")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "POST",
						},
					}),
				POST: {
					middleware: [
						localApplicationMiddleware,
					],
					handler: ({ context }) => handleResourceReplaceFn(context.localRequest),
				},
			}),
	},
});
