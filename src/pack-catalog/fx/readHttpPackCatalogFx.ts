import { packCatalogFn } from "~/pack-catalog/serverfn/PackCatalogServerFns";
import { Effect } from "effect";
import { PackCatalogError } from "../error/PackCatalogError";
import { PackCatalogSchema } from "../schema/PackCatalogSchema";

/** Reads one authenticated API projection of a live CDN catalog without fetching gameplay. */
export const readHttpPackCatalogFx = Effect.fn("readHttpPackCatalogFx")(
	({ url, fetchFn }: { readonly url: string; readonly fetchFn: typeof fetch }) =>
		Effect.tryPromise({
			try: async (signal) => {
				const value = await packCatalogFn({
					data: {
						url,
					},
					fetch: fetchFn,
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(10_000),
					]),
				});
				if (value instanceof Response) {
					await value.body?.cancel();
					throw new Error(`The server operation failed (HTTP ${value.status}).`);
				}
				return PackCatalogSchema.parse(value);
			},
			catch: (cause) =>
				new PackCatalogError({
					url,
					reason: "unavailable",
					message: "Could not read the pack catalog.",
					cause,
				}),
		}),
);
