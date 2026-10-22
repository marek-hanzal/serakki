import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { CloudBackend } from "~/application-backend/service/CloudBackend";

export const Route = createFileRoute("/api/registration")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const availability = await cloudRuntime.runPromise(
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
