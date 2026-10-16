import { createFileRoute } from "@tanstack/react-router";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { AuthMail } from "~/authentication-mail/service/AuthMail";
import { Effect } from "effect";

export const Route = createFileRoute("/api/auth/email")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				POST: ({ request }) =>
					cloudRuntime.runPromise(
						Effect.flatMap(AuthMail, (mail) => mail.handleWebhookFx(request)),
						{
							signal: request.signal,
						},
					),
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "POST",
							"Cache-Control": "no-store",
						},
					}),
			}),
	},
});
