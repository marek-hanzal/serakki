import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { cloudHostMiddleware } from "~/application-backend/middleware/cloudHostMiddleware";

export const Route = createFileRoute("/api/registration")({
	server: {
		middleware: [
			cloudHostMiddleware,
		],
		handlers: {
			GET: async ({ request, context: { cloudHost } }) => {
				const availability = await cloudHost.runPromiseFn(
					Effect.flatMap(CloudBackend, (cloud) => cloud.registration.readFx),
					{
						signal: request.signal,
					},
				);
				return Response.json(availability, {
					headers: {
						"Cache-Control": "no-store",
					},
				});
			},
		},
	},
});
