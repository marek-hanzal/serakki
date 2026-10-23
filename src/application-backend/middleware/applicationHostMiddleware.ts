import { type ApplicationRequest } from "~/application-backend/type/ApplicationRequest";
import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { Effect } from "effect";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { assertDocumentAccountFx } from "~/authentication/fx/assertDocumentAccountFx";
import type {} from "~/application-backend/type/ServerRequestContext";
/** Host selection is process-owned. Account identity is admitted anew for every request. */
export const applicationHostMiddleware = createMiddleware().server(
	async ({ request, context, next: nextFn }) => {
		setResponseHeader("Cache-Control", "no-store");
		setResponseHeader("Referrer-Policy", "no-referrer");
		const host = context?.serverHost;
		if (host === undefined)
			throw new Response("Application host is unavailable.", {
				status: 503,
			});
		let applicationRequest: ApplicationRequest;
		if (host.type === "local") {
			if (host.local === undefined)
				throw new Response("Native application is starting or retiring.", {
					status: 503,
				});
			const local = host.local;
			applicationRequest = {
				type: "local",
				local,
				request,
			};
		} else {
			const { cloudHost } = host;
			const cloud = await cloudHost.runPromiseFn(CloudBackend);
			const origin = request.headers.get("origin");
			if (
				(origin !== null && origin !== cloud.origin) ||
				(request.method === "POST" && origin === null)
			)
				throw new Response("Request origin is not allowed.", {
					status: 403,
				});
			const admission = await cloudHost.runPromiseFn(
				cloud.auth.readSessionFx(request).pipe(Effect.result),
				{
					signal: request.signal,
				},
			);
			if (admission._tag === "Failure")
				throw new Response("Sign in to continue.", {
					status: admission.failure.reason === "session" ? 401 : 503,
				});
			if (admission.success.cookies.length > 0)
				setResponseHeader("Set-Cookie", [
					...admission.success.cookies,
				]);
			const document = await cloudHost.runPromiseFn(
				assertDocumentAccountFx(request, admission.success.user).pipe(Effect.result),
				{
					signal: request.signal,
				},
			);
			if (document._tag === "Failure") throw document.failure;
			applicationRequest = {
				type: "cloud",
				cloud,
				cloudHost,
				request,
				session: admission.success,
			};
		}
		return nextFn({
			context: {
				applicationRequest,
			},
		});
	},
);
