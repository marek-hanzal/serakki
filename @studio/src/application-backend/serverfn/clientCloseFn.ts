import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { clientIdentityMiddleware } from "~studio/application-backend/middleware/clientIdentityMiddleware";

export const clientCloseFn = createServerFn({
	method: "POST",
})
	.middleware([
		clientIdentityMiddleware,
	])
	.handler(async ({ context }) => {
		const { local, request, clientId } = context.localClient;
		await local.runPromiseFn(
			local.clients.closeActiveFx(
				clientId,
				request.headers.get("x-serakki-generation") ?? undefined,
				(id) => Effect.tryPromise(() => local.releaseClientFn(id)),
			),
		);
	});
