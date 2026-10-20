import { type ApplicationRequest } from "~/application-backend/type/ApplicationRequest";
import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { Effect } from "effect";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { readLocalBackendFx } from "~/application-backend/fx/readLocalBackendFx";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { assertDocumentAccountFx } from "~/authentication/fx/assertDocumentAccountFx";
/** Host selection is process-owned. Account identity is admitted anew for every request. */
export const applicationHostMiddleware = createMiddleware().server(
	async ({ request, next: nextFn }) => {
		setResponseHeader("Cache-Control", "no-store");
		setResponseHeader("Referrer-Policy", "no-referrer");
		const local = Effect.runSync(readLocalBackendFx);
		let applicationRequest: ApplicationRequest;
		if (local !== undefined) {
			applicationRequest = {
				type: "local",
				local,
				request,
			};
		} else {
			const cloud = await cloudRuntime.runPromise(CloudBackend);
			const origin = request.headers.get("origin");
			if (
				(origin !== null && origin !== cloud.origin) ||
				(request.method === "POST" && origin === null)
			)
				throw new Response("Request origin is not allowed.", {
					status: 403,
				});
			const admission = await cloudRuntime.runPromise(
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
			const document = await cloudRuntime.runPromise(
				assertDocumentAccountFx(request, admission.success.user).pipe(Effect.result),
				{
					signal: request.signal,
				},
			);
			if (document._tag === "Failure") throw document.failure;
			applicationRequest = {
				type: "cloud",
				cloud,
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
