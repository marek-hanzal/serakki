import { Effect } from "effect";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requireUserFileEntitlementsFx } from "./requireUserFileEntitlementsFx";
import { EntitlementError } from "~/entitlement/error/EntitlementError";

/** Lazy media refreshes its short-lived grant on use; the API returns headers only. */
export const redirectUserFileFx = Effect.fn("redirectUserFileFx")(function* (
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
	const result = yield* requireUserFileEntitlementsFx(userId, [
		input.data,
	]).pipe(
		Effect.andThen(
			Effect.flatMap(UserDataFileSigner, (signer) => signer.signFx(userId, input.data)),
		),
		Effect.result,
	);
	if (result._tag === "Failure")
		return new Response("User file storage is unavailable.", {
			status:
				result.failure instanceof EntitlementError && result.failure.reason === "forbidden"
					? 403
					: 503,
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
