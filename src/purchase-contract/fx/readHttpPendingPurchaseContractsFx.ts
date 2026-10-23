import { Effect } from "effect";
import { PurchaseContractNoticeSchema } from "../schema/PurchaseContractNoticeSchema";
import { readPendingPurchaseContractsFn } from "../serverfn/readPendingPurchaseContractsFn";

/** Admission reads availability without recording a display or acquiring game content. */
export const readHttpPendingPurchaseContractsFx = Effect.fn("readHttpPendingPurchaseContractsFx")(
	(fetchFn: typeof fetch) =>
		Effect.tryPromise(async (signal) => {
			const response = await readPendingPurchaseContractsFn({
				fetch: fetchFn,
				signal,
			});
			if (response instanceof Response)
				throw new Error("Purchase documents are unavailable.");
			signal.throwIfAborted();
			return PurchaseContractNoticeSchema.array().parse(response);
		}),
);
