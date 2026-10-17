import { Effect } from "effect";
import { PackCatalogError } from "../error/PackCatalogError";
import { PackCatalogSchema } from "../schema/PackCatalogSchema";

/** Reads one public channel snapshot directly from Bunny without account or gameplay admission. */
export const readHttpPackCatalogFx = Effect.fn("readHttpPackCatalogFx")(
	({ url, fetchFn }: { readonly url: string; readonly fetchFn: typeof fetch }) =>
		Effect.tryPromise(async (signal) => {
			const source = new URL(`${url.replace(/\/+$/u, "")}/`);
			const response = await fetchFn(new URL("catalog/games.json", source).href, {
				credentials: "omit",
				signal,
			});
			if (!response.ok) {
				await response.body?.cancel();
				throw new Error(`The catalog request failed (HTTP ${response.status}).`);
			}
			const catalog = PackCatalogSchema.parse(await response.json());
			if (catalog.url !== source.href)
				throw new Error("The catalog belongs to a different source.");
			return catalog;
		}).pipe(
			Effect.timeout("20 seconds"),
			Effect.mapError(
				(cause) =>
					new PackCatalogError({
						url,
						reason: "unavailable",
						message: "Could not read the pack catalog.",
						cause,
					}),
			),
		),
);
