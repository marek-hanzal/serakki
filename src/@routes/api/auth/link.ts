import { createFileRoute } from "@tanstack/react-router";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { AuthMail } from "~/authentication-mail/service/AuthMail";
import { Effect } from "effect";

export const Route = createFileRoute("/api/auth/link")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				HEAD: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET",
							"Cache-Control": "no-store",
						},
					}),
				GET: ({ request }) =>
					cloudRuntime.runPromise(
						Effect.flatMap(AuthMail, (mail) => mail.openLinkFx(request)),
						{
							signal: request.signal,
						},
					),
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET",
							"Cache-Control": "no-store",
						},
					}),
			}),
	},
});
