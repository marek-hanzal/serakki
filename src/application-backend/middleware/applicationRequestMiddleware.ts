import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { Effect } from "effect";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import type { LocalBackend } from "~/application-backend/service/ApplicationBackend";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { readLocalBackendFx } from "~/application-backend/layer/LocalLayer";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";
import { assertDocumentAccountFx } from "~/authentication/fx/assertDocumentAccountFx";

/** Host selection is process-owned. Account identity is admitted anew for every request. */
export const applicationHostMiddleware = createMiddleware().server(
	async ({ request, next: nextFn }) => {
		setResponseHeader("Cache-Control", "no-store");
		setResponseHeader("Referrer-Policy", "no-referrer");
		const local = Effect.runSync(readLocalBackendFx);
		let applicationRequest: applicationRequestMiddleware.Request;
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

/** Native media keeps its launch grant; cloud product requests spend one verified-account budget. */
export const applicationRateLimitMiddleware = createMiddleware()
	.middleware([
		applicationHostMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		if (admitted.type === "cloud") {
			const result = await cloudRuntime.runPromise(
				admitCloudUserRequestFx(admitted.cloud, admitted.session.user).pipe(Effect.result),
				{
					signal: admitted.request.signal,
				},
			);
			if (result._tag === "Failure") throw result.failure;
		}
		return nextFn();
	});

/** The same client capability supplies early rejection and the runner's atomic permit recheck. */
export const applicationRequestMiddleware = createMiddleware()
	.middleware([
		applicationRateLimitMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		if (
			admitted.type === "local" &&
			!admitted.local.clients.isActiveFn(
				admitted.request.headers.get("x-serakki-client") ?? "",
			)
		)
			throw new Response("This application session was replaced.", {
				status: 410,
			});
		return nextFn();
	});

export namespace applicationRequestMiddleware {
	export type Request =
		| {
				readonly type: "local";
				readonly local: LocalBackend;
				readonly request: globalThis.Request;
		  }
		| {
				readonly type: "cloud";
				readonly cloud: CloudBackend;
				readonly request: globalThis.Request;
				readonly session: HostedAuth.Session;
		  };
}

/** Native-only functions retain truthful filesystem requirements after admission. */
export const localApplicationMiddleware = createMiddleware()
	.middleware([
		applicationRequestMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		if (admitted.type !== "local")
			throw new Response("Native application capability is unavailable.", {
				status: 503,
			});
		return nextFn({
			context: {
				localRequest: admitted,
			},
		});
	});
