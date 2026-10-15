import { createServerFn, createMiddleware } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { applicationHostMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import type { LocalBackend } from "~/application-backend/service/ApplicationBackend";
// Opening admits a new native UUID; closing retains the same header boundary without requiring it to remain active.
const clientIdentityMiddleware = createMiddleware()
	.middleware([
		applicationHostMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		const localClient:
			| {
					readonly local: LocalBackend;
					readonly request: Request;
					readonly clientId: string;
			  }
			| undefined =
			admitted.type === "local"
				? {
						local: admitted.local,
						request: admitted.request,
						clientId: z.uuid().parse(admitted.request.headers.get("x-serakki-client")),
					}
				: undefined;
		return nextFn({
			context: {
				localClient,
			},
		});
	});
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
export const clientCloseFn = createServerFn({
	method: "POST",
})
	.middleware([
		clientIdentityMiddleware,
	])
	.handler(async ({ context }) => {
		const client = context.localClient;
		if (client === undefined) return;
		const { local, request, clientId } = client;
		await local.runPromiseFn(
			local.clients.closeActiveFx(
				clientId,
				request.headers.get("x-serakki-generation") ?? undefined,
				(id) => Effect.tryPromise(() => local.releaseClientFn(id)),
			),
		);
	});
