import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { cloudHostMiddleware } from "~/application-backend/middleware/cloudHostMiddleware";

/** Stripe's signature admits this protocol request independently of browser sessions and Origin. */
export const Route = createFileRoute("/api/stripe/webhook")({
	server: {
		middleware: [
			cloudHostMiddleware,
		],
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
					handler: ({ request, context: { cloudHost } }) =>
						cloudHost.runPromiseFn(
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
