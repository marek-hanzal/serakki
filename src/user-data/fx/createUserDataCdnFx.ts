import { createHmac } from "node:crypto";
import { Clock, Effect } from "effect";
import { z } from "zod";
import { readUserDataPrefixFn } from "~/user-data/fn/readUserDataPrefixFn";
import { UserDataAccessError } from "~/user-data/error/UserDataAccessError";
import type { UserDataCdn } from "~/user-data/service/UserDataCdn";

const configurationSchema = z.strictObject({
	origin: z.url().refine((value) => {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			url.username === "" &&
			url.password === "" &&
			url.pathname === "/" &&
			url.search === "" &&
			url.hash === ""
		);
	}),
	key: z.string().min(1),
});

/** Captures server configuration without granting access or requiring SQL at startup. */
export const createUserDataCdnFx = Effect.fn("createUserDataCdnFx")(function* (props: {
	readonly origin: string | undefined;
	readonly key: string | undefined;
}) {
	const configuration = configurationSchema.safeParse(props);
	const service: UserDataCdn = {
		issueAccessFx: Effect.fn("issueUserDataAccessFx")(function* (userId) {
			if (!configuration.success)
				return yield* Effect.fail(
					new UserDataAccessError({
						reason: "configuration",
					}),
				);
			// IdSchema retains exact identity; this boundary admits only one unambiguous path segment.
			const storagePrefix = readUserDataPrefixFn(userId);
			if (storagePrefix === undefined)
				return yield* Effect.fail(
					new UserDataAccessError({
						reason: "identity",
					}),
				);
			const prefix = `/${storagePrefix}`;
			const expiresAt = Math.floor((yield* Clock.currentTimeMillis) / 1000) + 3600;
			// Bunny signs raw parameter values; encoding belongs only to the delivered URL.
			const signature = createHmac("sha256", configuration.data.key)
				.update(`${prefix}${expiresAt}token_path=${prefix}`)
				.digest("base64url");
			const origin = new URL(configuration.data.origin).origin;
			return {
				baseUrl: `${origin}/bcdn_token=HS256-${signature}&token_path=${encodeURIComponent(prefix)}&expires=${expiresAt}${prefix}`,
				prefix,
				expiresAt,
			};
		}),
	};
	return service;
});
