import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { CloudBackend } from "~/application-backend/service/CloudBackend";

/** Stripe's signature admits this protocol request independently of browser sessions and Origin. */
export const Route = createFileRoute("/api/stripe/webhook")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "POST",
							"Cache-Control": "no-store",
						},
					}),
				POST: {
					handler: ({ request }) =>
						cloudRuntime.runPromise(
							Effect.gen(function* () {
								const cloud = yield* CloudBackend;
								return yield* cloud.stripeWebhookFx(request);
							}),
							{
								signal: request.signal,
							},
						),
				},
			}),
	},
});
