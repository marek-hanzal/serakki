import { Effect } from "effect";

import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";

interface PlaceOutputForTestProps {
	readonly originItemId: RuntimeIdSchema.Type;
	readonly output: OutcomePlanSchema.Type;
}

/**
 * Keeps atomic placement assertions on the canonical resolver and apply transition.
 */
export const placeOutputForTestFx = Effect.fn("placeOutputForTestFx")(function* ({
	originItemId,
	output,
}: PlaceOutputForTestProps) {
	return yield* modifyRuntimeFx((runtime) => {
		return Effect.gen(function* () {
			const origin = yield* readRuntimeItemByIdFx({
				itemId: originItemId,
				runtime,
			});
			const resolved = yield* resolveOutcomeTableFx({
				definitions: origin.item,
				ownerItemId: origin.id,
				subject: origin,
				contextRuntime: runtime,
				origin: origin.location,
				outcome: output,
			});

			const applied = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
			if (applied.type === "block") return yield* applied.error;
			return [
				applied,
				applied.runtime,
			] as const;
		});
	});
});
