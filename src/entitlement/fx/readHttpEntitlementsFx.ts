import { Effect } from "effect";
import { z } from "zod";
import { readEntitlementsFn } from "~/entitlement/serverfn/readEntitlementsFn";
import { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
export const readHttpEntitlementsFx = (fetchFn: typeof fetch) =>
	Effect.tryPromise({
		try: async (signal) => {
			const value = await readEntitlementsFn({
				fetch: fetchFn,
				signal: AbortSignal.any([
					signal,
					AbortSignal.timeout(20_000),
				]),
			});
			if (value instanceof Response) {
				await value.body?.cancel();
				throw new Error("Entitlement request failed.");
			}
			return z.array(EntitlementSchema).parse(value);
		},
		catch: () =>
			new EntitlementError({
				reason: "unavailable",
			}),
	});
