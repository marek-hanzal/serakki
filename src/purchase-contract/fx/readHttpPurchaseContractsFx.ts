import { Effect } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { StripeError } from "~/stripe/error/StripeError";
import { PurchaseContractSummarySchema } from "../schema/PurchaseContractSummarySchema";
import { readPurchaseContractsFn } from "../serverfn/readPurchaseContractsFn";

/** Route admission owns the account-bound read through response decoding. */
export const readHttpPurchaseContractsFx = Effect.gen(function* () {
	const { fetchFn } = yield* BackendConnection;
	const controller = new AbortController();
	return yield* Effect.tryPromise({
		try: async () => {
			const value = await readPurchaseContractsFn({
				fetch: fetchFn,
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(20_000),
				]),
			});
			if (value instanceof Response) throw new Error("Purchase documents are unavailable.");
			return PurchaseContractSummarySchema.array().parse(value);
		},
		catch: () =>
			new StripeError({
				reason: "unavailable",
			}),
	}).pipe(Effect.ensuring(Effect.sync(() => controller.abort())));
});
