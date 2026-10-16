import { Effect } from "effect";
import { z } from "zod";
import { stripeLicensesFn } from "../serverfn/StripeServerFns";
import { LicenseSchema } from "../schema/LicenseSchema";
import { StripeError } from "../error/StripeError";

export const readHttpStripeLicensesFx = Effect.fn("readHttpStripeLicensesFx")(
	(fetchFn: typeof fetch) =>
		Effect.tryPromise({
			try: async (signal) => {
				const value = await stripeLicensesFn({
					fetch: fetchFn,
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(20_000),
					]),
				});
				if (value instanceof Response) {
					await value.body?.cancel();
					throw new Error("The license request failed.");
				}
				return z.array(LicenseSchema).parse(value);
			},
			catch: () =>
				new StripeError({
					reason: "unavailable",
				}),
		}),
);
