import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { localApplicationMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { ResourceReplaceHandler } from "~/resource-authoring/server/ResourceUploadHandlers";

export const Route = createFileRoute("/api/editor/resources/replace")({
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
					handler: ({ context }) => ResourceReplaceHandler(context.localRequest),
				},
			}),
	},
});
