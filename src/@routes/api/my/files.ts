import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { readBoundedCloudRequestFx } from "~/application-backend/fx/readBoundedCloudRequestFx";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";
import type { IdSchema } from "~/game-value/schema/IdSchema";

const requestSchema = RemoteFileRequestSchema.or(RemoteFileRequestSchema.array().min(1).max(64));

/** Lazy media refreshes its short-lived grant on use; the API returns headers only. */
const redirectUserFileFx = Effect.fn("redirectUserFileFx")(function* (
	userId: IdSchema.Type,
	request: Request,
	action: "read" | "stat",
) {
	const input = RemoteFileRequestSchema.safeParse({
		action,
		path: new URL(request.url).searchParams.get("path"),
	});
	if (!input.success)
		return new Response("Invalid file path.", {
			status: 400,
		});
	const result = yield* Effect.flatMap(UserDataFileSigner, (signer) =>
		signer.signFx(userId, input.data),
	).pipe(Effect.result);
	if (result._tag === "Failure")
		return new Response("User file storage is unavailable.", {
			status: 503,
		});
	// Start merges event cookies into redirects; the grant response owns its other headers.
	return new Response(null, {
		status: 307,
		headers: {
			Location: result.success.url,
			"Cache-Control": "no-store",
			"Referrer-Policy": "no-referrer",
		},
	});
});

/** Parent admission owns account identity. This endpoint receives signing metadata, never files. */
export const Route = createFileRoute("/api/my/files")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				GET: {
					handler: ({ request, context: { user } }) =>
						cloudRuntime.runPromise(redirectUserFileFx(user.id, request, "read"), {
							signal: request.signal,
						}),
				},
				HEAD: {
					handler: ({ request, context: { user } }) =>
						cloudRuntime.runPromise(redirectUserFileFx(user.id, request, "stat"), {
							signal: request.signal,
						}),
				},
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "GET, HEAD, POST",
						},
					}),
				POST: {
					handler: async ({ request, context: { user } }) => {
						const body = await cloudRuntime.runPromise(
							readBoundedCloudRequestFx({
								request,
								maxBytes: 131_072,
							}).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						if (body._tag === "Failure")
							return new Response("Invalid file signing metadata.", {
								status: body.failure.reason === "limit" ? 413 : 400,
							});
						const input = requestSchema.safeParse(
							await body.success.json().catch(() => undefined),
						);
						if (!input.success)
							return new Response("Invalid file signing metadata.", {
								status: 400,
							});
						const operations = Array.isArray(input.data)
							? input.data
							: [
									input.data,
								];
						const result = await cloudRuntime.runPromise(
							Effect.flatMap(UserDataFileSigner, (signer) =>
								Effect.forEach(
									operations,
									(operation) => signer.signFx(user.id, operation),
									{
										concurrency: 8,
									},
								),
							).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						if (result._tag === "Failure")
							return new Response("User file storage is unavailable.", {
								status: 503,
							});
						return Response.json(
							Array.isArray(input.data) ? result.success : result.success[0],
							{
								headers: {
									"X-Content-Type-Options": "nosniff",
								},
							},
						);
					},
				},
			}),
	},
});
