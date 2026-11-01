import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { autofillLineInputsRuntimeFx } from "~/production-input/fx/autofillLineInputsRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace autofillLineInputsFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
	}

	export interface Result {
		readonly scheduledQuantity: number;
		readonly remainingMissingQuantity: number;
	}
}

/**
 * Atomically admits disjoint physical Item identities into line-input deliveries.
 *
 * Each source identity targets one exact input slot. Actual input remains unchanged until delivery
 * settlement, so readiness and start commands observe only material that has physically arrived.
 */
export const autofillLineInputsFx = Effect.fn("autofillLineInputsFx")(function* ({
	ownerItemId,
	executionUid,
}: autofillLineInputsFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const autofill = yield* autofillLineInputsRuntimeFx({
				ownerItemId,
				executionUid,
				runtime,
			});
			return [
				autofill.result,
				autofill.runtime,
				autofill.facts,
			] as const;
		}),
	);
});
