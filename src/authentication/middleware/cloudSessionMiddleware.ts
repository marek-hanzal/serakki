import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { Effect } from "effect";
import { cloudAccountMiddleware } from "~/authentication/middleware/cloudAccountMiddleware";
/** Renewal cookies belong to this request and survive subsequent domain rejection. */
export const cloudSessionMiddleware = createMiddleware()
	.middleware([
		cloudAccountMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const { cloud, cloudHost, request } = context;
		const result = await cloudHost.runPromiseFn(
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
