import { Effect } from "effect";
import { z } from "zod";
import { readEntitlementsFn, syncEntitlementsFn } from "../serverfn/EntitlementServerFns";
import { EntitlementSchema } from "../schema/EntitlementSchema";
import { EntitlementError } from "../error/EntitlementError";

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
			z.strictObject({
				refreshed: z.literal(true),
			}).parse(value);
		},
		catch: () =>
			new EntitlementError({
				reason: "unavailable",
			}),
	});
