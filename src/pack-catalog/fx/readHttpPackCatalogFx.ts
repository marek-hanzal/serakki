import { Effect } from "effect";
import { PackCatalogError } from "../error/PackCatalogError";
import { PackCatalogSchema } from "../schema/PackCatalogSchema";

/** Reads one authenticated API projection of a live CDN catalog without fetching gameplay. */
export const readHttpPackCatalogFx = Effect.fn("readHttpPackCatalogFx")(
	({
		apiUrl,
		url,
		fetchFn,
	}: {
		readonly apiUrl: string;
		readonly url: string;
		readonly fetchFn: typeof fetch;
	}) =>
		Effect.tryPromise({
			try: async (signal) => {
				const target = new URL(`${apiUrl.replace(/\/$/, "")}/catalog`);
				target.searchParams.set("url", url);
				const response = await fetchFn(target, {
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(10_000),
					]),
				});
				if (!response.ok) {
					await response.body?.cancel();
					throw new Error(`Catalog is unavailable (HTTP ${response.status}).`);
				}
				return PackCatalogSchema.parse(await response.json());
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
