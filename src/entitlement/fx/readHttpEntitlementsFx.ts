import { Effect } from "effect";
import { z } from "zod";
import { readEntitlementsFn } from "~/entitlement/serverfn/readEntitlementsFn";
import { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
export const readHttpEntitlementsFx = (fetchFn: typeof fetch) =>
	Effect.gen(function* () {
		const requestController = new AbortController();
		return yield* Effect.tryPromise({
			try: async () => {
				const value = await readEntitlementsFn({
					fetch: fetchFn,
					signal: AbortSignal.any([
						requestController.signal,
						AbortSignal.timeout(20_000),
					]),
				});
				if (value instanceof Response) {
					throw new Error("Entitlement request failed.");
				}
				return z.array(EntitlementSchema).parse(value);
			},
			catch: () =>
				new EntitlementError({
					reason: "unavailable",
				}),
		}).pipe(
			// The SDK can throw at headers before returning a Response to the rejection branch.
			Effect.ensuring(Effect.sync(() => requestController.abort())),
		);
	});
