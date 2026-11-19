import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { handleResourceImportFn } from "~studio/resource-authoring/handler/handleResourceImportFn";

export const Route = createFileRoute("/api/studio/resources/import")({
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
					handler: ({ context }) => handleResourceImportFn(context.localRequest),
				},
			}),
	},
});
