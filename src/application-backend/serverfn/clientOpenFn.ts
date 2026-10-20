import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { clientIdentityMiddleware } from "~/application-backend/middleware/clientIdentityMiddleware";

export const clientOpenFn = createServerFn({
	method: "POST",
})
	.middleware([
		clientIdentityMiddleware,
	])
	.handler(async ({ context }) => {
		const client = context.localClient;
		if (client === undefined) return;
		const { local, request, clientId } = client;
		const opened = await local.runPromiseFn(
			local.clients.openFx(
				clientId,
				(id) => Effect.tryPromise(() => local.releaseClientFn(id)),
				request.signal,
			),
			{
				signal: request.signal,
			},
		);
		if (!opened)
			throw new Response(null, {
				status: 499,
			});
	});
