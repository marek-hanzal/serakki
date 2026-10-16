import { Effect } from "effect";
import { z } from "zod";
import { stripeCatalogFn } from "../serverfn/StripeServerFns";
import { ProductSchema } from "../schema/ProductSchema";
import { StripeError } from "../error/StripeError";

export const readHttpStripeCatalogFx = Effect.fn("readHttpStripeCatalogFx")(
	(fetchFn: typeof fetch) =>
		Effect.tryPromise({
			try: async (signal) => {
				const value = await stripeCatalogFn({
					fetch: fetchFn,
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(20_000),
					]),
				});
				if (value instanceof Response) {
					await value.body?.cancel();
					throw new Error("The catalog request failed.");
				}
				return z.array(ProductSchema).parse(value);
			},
			catch: () =>
				new StripeError({
					reason: "unavailable",
				}),
		}),
);
