import { Effect } from "effect";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { resolveOutcomeRulesEnabledFx } from "./resolveOutcomeRulesEnabledFx";
import { rollQuantityFx } from "./rollQuantityFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A rejected item consumes no quantity randomness and is never replaced. */
export const resolveItemOutcomeFx = Effect.fn("resolveItemOutcomeFx")(function* ({
	outcome,
	origin,
	subjectItemId,
}: {
	readonly outcome: ItemOutcomeSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly subjectItemId?: IdSchema.Type;
}) {
	if (
		!(yield* resolveOutcomeRulesEnabledFx({
			origin,
			rules: outcome.rules,
			subjectItemId,
		}))
	)
		return undefined;
	return {
		type: "item",
		itemUid: outcome.itemUid,
		placement: outcome.placement,
		...(outcome.spaceUid === undefined
			? {}
			: {
					spaceUid: outcome.spaceUid,
				}),
		...(outcome.position === undefined
			? {}
			: {
					position: outcome.position,
				}),
		quantity: yield* rollQuantityFx({
			quantity: outcome.quantity,
		}),
	} satisfies ResolvedOutcome.Item;
});
