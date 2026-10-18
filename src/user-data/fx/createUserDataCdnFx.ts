import { Effect } from "effect";
import { z } from "zod";
import { readUserDataPrefixFn } from "~/user-data/fn/readUserDataPrefixFn";
import { UserDataAccessError } from "~/user-data/error/UserDataAccessError";
import type { UserDataCdn } from "~/user-data/service/UserDataCdn";
import { issueBunnyDirectoryAccessFx } from "~/resource-delivery/fx/issueBunnyDirectoryAccessFx";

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
			return yield* issueBunnyDirectoryAccessFx({
				origin: new URL(configuration.data.origin).origin,
				key: configuration.data.key,
				prefix: `/${storagePrefix}editor/`,
			});
		}),
	};
	return service;
});
