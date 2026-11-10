import { Effect } from "effect";

import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";

interface AssertPlacementPlanCompleteProps {
	readonly plan: PlacementPlan;
	readonly quantity: PositiveIntegerSchema.Type;
}

/**
 * Rejects one partial placement plan that does not cover its requested quantity.
 */
export const assertPlacementPlanCompleteFx = Effect.fnUntraced(function* ({
	plan,
	quantity,
}: AssertPlacementPlanCompleteProps) {
	if (plan.spawn.length === quantity) return plan;

	return yield* Effect.fail(
		new PlacementUnavailableError({
			reason: PlacementUnavailableError.Reason.BoardFull,
		}),
	);
});
