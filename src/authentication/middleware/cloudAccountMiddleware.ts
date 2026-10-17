import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";
import { assertDocumentAccountFx } from "../fx/assertDocumentAccountFx";

/** Public account entry admits origin and Auth availability without requiring a signed-in user. */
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

/** Protected document operations bind their original account before budget or domain admission. */
export const cloudDocumentSessionMiddleware = createMiddleware()
	.middleware([
		cloudSessionMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const result = await cloudRuntime.runPromise(
			assertDocumentAccountFx(context.request, context.user).pipe(Effect.result),
			{
				signal: context.request.signal,
			},
		);
		if (result._tag === "Failure") throw result.failure;
		return nextFn();
	});

/** Account APIs retain renewal → document constraint → budget → protected work ordering. */
export const cloudUserRequestMiddleware = createMiddleware()
	.middleware([
		cloudDocumentSessionMiddleware,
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
