import { Effect } from "effect";

import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";

/** Acquires movement control without relocating, revising or freezing the item. */
export const holdItemMovementFx = Effect.fn("holdItemMovementFx")(function* ({
	itemId,
	location,
	revision,
}: {
	readonly itemId: IdSchema.Type;
	readonly location: BoardLocationSchema.Type;
	readonly revision?: RevisionSchema.Type;
}) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const item = runtime.items.find((candidate) => candidate.id === itemId);
			if (item === undefined || (revision !== undefined && item.revision !== revision))
				return [
					null,
					runtime,
				] as const;
			if (
				item.location.scope !== "board" ||
				item.movementHoldId !== undefined ||
				!isSameGridLocationFn({
					left: item.location,
					right: location,
				})
			)
				return [
					null,
					runtime,
				] as const;
			const hold = {
				itemId,
				holdId: `movement-hold:${yield* (yield* RuntimeIdentityFx)}`,
			} satisfies ItemMovementHold;
			return [
				hold,
				{
					...runtime,
					items: runtime.items.map((candidate) =>
						candidate.id === itemId
							? {
									...candidate,
									movementHoldId: hold.holdId,
								}
							: candidate,
					),
				},
			] as const;
		}),
	);
});
