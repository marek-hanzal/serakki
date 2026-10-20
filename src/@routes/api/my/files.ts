import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { withBoundedCloudRequestFx } from "~/application-backend/fx/withBoundedCloudRequestFx";
import { RequestBodyError } from "~/application-backend/error/RequestBodyError";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";
import { redirectUserFileFx } from "~/user-data/fx/redirectUserFileFx";
import { requireUserFileEntitlementsFx } from "~/user-data/fx/requireUserFileEntitlementsFx";
import { EntitlementError } from "~/entitlement/error/EntitlementError";

const requestSchema = RemoteFileRequestSchema.or(RemoteFileRequestSchema.array().min(1).max(64));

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
							withBoundedCloudRequestFx({
								request,
								maxBytes: 131_072,
								handleRequestFn: (incoming) =>
									incoming.json().catch(() => undefined),
							}).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						if (body._tag === "Failure")
							return new Response("Invalid file signing metadata.", {
								status:
									body.failure instanceof RequestBodyError &&
									body.failure.reason === "limit"
										? 413
										: 400,
							});
						const input = requestSchema.safeParse(body.success);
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
							requireUserFileEntitlementsFx(user.id, operations).pipe(
								Effect.andThen(
									Effect.flatMap(UserDataFileSigner, (signer) =>
										Effect.forEach(
											operations,
											(operation) => signer.signFx(user.id, operation),
											{
												concurrency: 8,
											},
										),
									),
								),
								Effect.result,
							),
							{
								signal: request.signal,
							},
						);
						if (result._tag === "Failure")
							return new Response("User file storage is unavailable.", {
								status:
									result.failure instanceof EntitlementError &&
									result.failure.reason === "forbidden"
										? 403
										: 503,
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
