import { Effect } from "effect";
import { z } from "zod";
import { ProductSchema } from "../schema/ProductSchema";
import { StripeError } from "../error/StripeError";

export const readHttpStripeCatalogFx = Effect.fn("readHttpStripeCatalogFx")(
	(fetchFn: typeof fetch) =>
		Effect.tryPromise({
			try: async (signal) => {
				const response = await fetchFn(
					import.meta.env?.VITE_SERAKKI_STRIPE_CATALOG_URL ??
						`${import.meta.env?.BASE_URL ?? "/"}catalog/stripe.json`,
					{
						credentials: "omit",
						signal: AbortSignal.any([
							signal,
							AbortSignal.timeout(20_000),
						]),
					},
				);
				if (!response.ok) {
					await response.body?.cancel();
					throw new Error("The catalog request failed.");
				}
				return z.array(ProductSchema).parse(await response.json());
			},
			catch: () =>
				new StripeError({
					reason: "unavailable",
				}),
		}),
);
