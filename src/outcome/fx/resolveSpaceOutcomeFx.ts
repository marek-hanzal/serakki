import type { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { Effect } from "effect";
import type { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveOutcomeRulesEnabledFx } from "./resolveOutcomeRulesEnabledFx";

export const resolveSpaceOutcomeFx = Effect.fn("resolveSpaceOutcomeFx")(function* ({
	outcome,
	ownerItemId,
	origin,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly outcome: SpaceOutcomeSchema.Type;
	readonly origin: BoardLocationSchema.Type;
}) {
	if (
		!(yield* resolveOutcomeRulesEnabledFx({
			origin,
			rules: outcome.rules,
			subjectItemId: ownerItemId,
		}))
	)
		return undefined;
	if (outcome.space === "previous") {
		const space = (yield* (yield* RuntimeFx).read).previousSpace;
		return space === undefined
			? undefined
			: ({
					type: "space",
					space,
				} satisfies ResolvedOutcome.Space);
	}
	if (outcome.space.type === "inventory")
		return {
			type: "inventory",
			ownerItemId,
			spaceUid: outcome.space.spaceUid,
		} satisfies ResolvedOutcome.Inventory;
	return {
		type: "space",
		space: readSpaceInstanceIdFn({
			spaceUid: outcome.space.spaceUid,
		}),
		spaceUid: outcome.space.spaceUid,
	} satisfies ResolvedOutcome.Space;
});
