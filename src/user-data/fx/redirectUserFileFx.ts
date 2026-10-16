import { Effect } from "effect";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";
import type { IdSchema } from "~/game-value/schema/IdSchema";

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
