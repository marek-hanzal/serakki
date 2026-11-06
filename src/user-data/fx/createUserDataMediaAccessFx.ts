import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";
import { readUserDataPrefixFn } from "~/user-data/fn/readUserDataPrefixFn";

/** One account document shares lazy, renewable read access across all stored Studio media. */
export const createUserDataMediaAccessFx = Effect.fn("createUserDataMediaAccessFx")(function* (
	connection: BackendConnection,
	account: IdSchema.Type,
) {
	const storagePrefix = readUserDataPrefixFn(account);
	const prefix = storagePrefix === undefined ? undefined : `/${storagePrefix}studio/`;
	let origin: string | undefined;
	const access = yield* createSignedAccessFx({
		keyFn: (_account: IdSchema.Type) => account,
		readyFx: connection.readyFx,
		acquireFx: (accounts) =>
			Effect.forEach(accounts, () =>
				Effect.tryPromise(async (signal) => {
					const response = await connection.fetchFn(`${connection.baseUrl}/my/storage`, {
						method: "GET",
						cache: "no-store",
						signal,
					});
					if (!response.ok) throw response;
					const grant = BunnyDirectoryAccessSchema.parse(await response.json());
					const url = new URL(grant.baseUrl);
					if (
						// biome-ignore lint/plugin/review-long-condition: The grant must bind the exact prefix to a safe URL at the expected origin before it can authorize media reads.
						grant.prefix !== prefix ||
						url.protocol !== "https:" ||
						url.username !== "" ||
						url.password !== "" ||
						url.search !== "" ||
						url.hash !== "" ||
						!url.pathname.endsWith(prefix) ||
						(origin !== undefined && url.origin !== origin)
					)
						throw new Error(
							"Private media renewal changed the accepted account directory.",
						);
					origin = url.origin;
					return grant;
				}),
			),
	});
	return (path: string, version: string): Effect.Effect<MediaUrl, unknown> =>
		connection.readyFx.pipe(
			Effect.andThen(
				Effect.try(() => {
					if (prefix === undefined || !path.startsWith("studio/"))
						throw new Error("Private media requires an exact account directory.");
					RemoteFileRequestSchema.parse({
						action: "read",
						path,
					});
					const relative = path
						.slice("studio/".length)
						.split("/")
						.map(encodeURIComponent)
						.join("/");
					return {
						key: JSON.stringify([
							account,
							path,
							version,
						]),
						useFx: (consumeFx) =>
							access.useFx(
								account,
								// Version owns media identity; unsigned query parameters invalidate Bunny's token.
								(grant) => consumeFx(`${grant.baseUrl}${relative}`),
								{
									retryRead: true,
								},
							),
					} satisfies MediaUrl;
				}),
			),
		);
});
