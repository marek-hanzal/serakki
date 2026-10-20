import { Effect } from "effect";
import { z } from "zod";
import { syncEntitlementsFn } from "~/entitlement/serverfn/syncEntitlementsFn";
import { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
export const syncHttpEntitlementsFx = (fetchFn: typeof fetch) =>
	Effect.tryPromise({
		try: async (signal) => {
			const value = await syncEntitlementsFn({
				fetch: fetchFn,
				signal: AbortSignal.any([
					signal,
					AbortSignal.timeout(25_000),
				]),
			});
			if (value instanceof Response) {
				await value.body?.cancel();
				throw new Error("Entitlement refresh failed.");
			}
			return z.array(EntitlementSchema).parse(value);
		},
		catch: () =>
			new EntitlementError({
				reason: "unavailable",
			}),
	});
