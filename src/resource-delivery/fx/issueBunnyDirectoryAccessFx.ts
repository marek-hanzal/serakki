import { createHmac } from "node:crypto";
import { Clock, Effect } from "effect";

/** Callers admit the origin and exact trailing-slash directory before issuing read access. */
export const issueBunnyDirectoryAccessFx = Effect.fn("issueBunnyDirectoryAccessFx")(function* ({
	origin,
	key,
	prefix,
}: {
	readonly origin: string;
	readonly key: string;
	readonly prefix: string;
}) {
	const expiresAt = Math.floor((yield* Clock.currentTimeMillis) / 1000) + 3600;
	// Bunny signs raw parameter values; encoding belongs only to the delivered URL.
	const signature = createHmac("sha256", key)
		.update(`${prefix}${expiresAt}token_path=${prefix}`)
		.digest("base64url");
	return {
		baseUrl: `${origin}/bcdn_token=HS256-${signature}&token_path=${encodeURIComponent(prefix)}&expires=${expiresAt}${prefix}`,
		prefix,
		expiresAt,
	};
});
