import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";

/** Public account entry admits origin and SDK availability without requiring a signed-in user. */
export const cloudAccountMiddleware = createMiddleware().server(
	async ({ request, next: nextFn }) => {
		const cloud = await cloudRuntime.runPromise(CloudBackend);
		setResponseHeader("Cache-Control", "no-store");
		setResponseHeader("Referrer-Policy", "no-referrer");
		const origin = request.headers.get("origin");
		if (
			(origin !== null && origin !== cloud.origin) ||
			(request.method === "POST" && origin === null)
		)
			throw new Response("Account request origin is not allowed.", {
				status: 403,
			});
		if (!cloud.auth.configured)
			throw new Response("Authentication is currently unavailable.", {
				status: 503,
			});
		return nextFn({
			context: {
				cloud,
				request,
			},
		});
	},
);

/** Renewal cookies belong to this request and survive subsequent domain rejection. */
export const cloudSessionMiddleware = createMiddleware()
	.middleware([
		cloudAccountMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const { cloud, request } = context;
		const result = await cloudRuntime.runPromise(
			cloud.auth.readSessionFx(request).pipe(Effect.result),
			{
				signal: request.signal,
			},
		);
		if (result._tag === "Failure")
			throw new Response("Sign in to continue.", {
				status: result.failure.reason === "session" ? 401 : 503,
			});
		if (result.success.cookies.length > 0)
			setResponseHeader("Set-Cookie", [
				...result.success.cookies,
			]);
		return nextFn({
			context: {
				session: result.success,
				user: result.success.user,
			},
		});
	});

/** Auth session lookup stays database-free; account APIs spend budget after live verification. */
export const cloudUserRequestMiddleware = createMiddleware()
	.middleware([
		cloudSessionMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const result = await cloudRuntime.runPromise(
			admitCloudUserRequestFx(context.cloud, context.user).pipe(Effect.result),
			{
				signal: context.request.signal,
			},
		);
		if (result._tag === "Failure") throw result.failure;
		return nextFn();
	});
