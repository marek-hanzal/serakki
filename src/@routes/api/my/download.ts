import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { withBoundedCloudRequestFx } from "~/application-backend/fx/withBoundedCloudRequestFx";
import { DesktopDownloadRequestSchema } from "~/desktop-download/schema/DesktopDownloadRequestSchema";
import { issueDesktopDownloadFx } from "~/desktop-download/fx/issueDesktopDownloadFx";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { RequestBodyError } from "~/application-backend/error/RequestBodyError";
import { PurchaseContractNoticeError } from "~/purchase-contract/error/PurchaseContractNoticeError";

/** Parent admission binds the live session, document account and ban before audit or signing. */
export const Route = createFileRoute("/api/my/download")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				POST: {
					handler: async ({ request, context: { user } }) => {
						const body = await cloudRuntime.runPromise(
							withBoundedCloudRequestFx({
								request,
								maxBytes: 8192,
								handleRequestFn: (incoming) =>
									incoming.json().catch(() => undefined),
							}).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						if (body._tag === "Failure")
							return new Response("Invalid download request.", {
								status:
									body.failure instanceof RequestBodyError &&
									body.failure.reason === "limit"
										? 413
										: 400,
							});
						const input = DesktopDownloadRequestSchema.safeParse(body.success);
						if (!input.success)
							return new Response("Invalid download request.", {
								status: 400,
							});
						const result = await cloudRuntime.runPromise(
							Effect.gen(function* () {
								const cloud = yield* CloudBackend;
								if (!input.data.file.startsWith("serakki-mini-"))
									yield* cloud.contracts.requireNoticeFx(user.id);
								return yield* issueDesktopDownloadFx({
									input: input.data,
									user: user.id,
									database: cloud.database,
									readEntitlementsFx: cloud.readEntitlementsFx(user.id),
									publicOrigin: process.env.SERAKKI_PUBLIC_ORIGIN,
									premiumOrigin: process.env.SERAKKI_PREMIUM_ORIGIN,
									premiumKey: process.env.SERAKKI_PREMIUM_KEY,
								});
							}).pipe(Effect.result),
							{
								signal: request.signal,
							},
						);
						if (result._tag === "Failure") {
							if (
								result.failure instanceof PurchaseContractNoticeError &&
								result.failure.reason === "pending"
							)
								return new Response(result.failure.message, {
									status: 409,
								});
							return new Response("Download is unavailable.", {
								status:
									result.failure instanceof EntitlementError &&
									result.failure.reason === "forbidden"
										? 403
										: 503,
							});
						}
						return Response.json(
							{
								url: result.success,
							},
							{
								headers: {
									"Cache-Control": "no-store",
									"Referrer-Policy": "no-referrer",
								},
							},
						);
					},
				},
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "POST",
						},
					}),
			}),
	},
});
