import { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { resolveDropPlacementFx } from "./resolveDropPlacementFx";

/** A retired or sleeping Self is never replaced with its successor or resurrected. */
export const applySelfDropOutcomeFx = Effect.fn("applySelfDropOutcomeFx")(function* ({
	outcome,
	origin,
	runtime,
}: {
	readonly outcome: ResolvedOutcome.SelfDrop;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const owner = runtime.items.find(({ id }) => id === outcome.ownerItemId);
	if (owner?.location.scope !== "board")
		return {
			runtime,
			facts: [],
		};
	const destination = yield* resolveDropPlacementFx({
		destination: outcome.destination,
		placement: outcome.placement,
		origin,
		runtime,
	});
	const moved = yield* relocateBoardItemFx({
		itemId: owner.id,
		originItemId: owner.id,
		origin: destination.origin,
		placement: outcome.placement,
		runtime: destination.runtime,
	}).pipe(
		Effect.catchTag("PlacementUnavailableError", (cause) =>
			Effect.fail(
				new DropDestinationUnavailableError({
					reason: match(cause.reason)
						.returnType<DropDestinationUnavailableError["reason"]>()
						.with(PlacementUnavailableError.Reason.BoardFull, () => "full")
						.with(PlacementUnavailableError.Reason.OwnInventory, () => "self-inventory")
						.exhaustive(),
					ownerItemId: owner.id,
					cause,
				}),
			),
		),
	);
	return {
		runtime: moved.runtime,
		facts: [
			...destination.facts,
			...moved.events,
		],
	};
});
