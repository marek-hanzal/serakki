import { resolveDropPlacementFx } from "./resolveDropPlacementFx";
import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { applyPlacementPlanFn } from "~/item-placement/fn/applyPlacementPlanFn";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { planDropPlacementFx } from "~/item-placement/fx/planDropPlacementFx";
import { planBestEffortDropPlacementFx } from "~/item-placement/fx/planBestEffortDropPlacementFx";
import { assertDropPlacementCapacityFx } from "~/item-placement/fx/assertDropPlacementCapacityFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { applyPositionedItemMergesFx } from "./applyPositionedItemMergesFx";

export namespace applyItemOutcomeFx {
	export interface Props {
		readonly drop: ResolvedOutcome.Item;
		readonly overflow?: "discard";
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly visitedMerges?: ReadonlySet<string>;
	}
}

type ItemPlacementState = {
	draft: RuntimeSchema.Type;
	results: PlacementPlan[];
	discarded: planBestEffortDropPlacementFx.Discarded[];
};

/** Item settlement owns placement and its explicit overflow policy. */
export const applyItemOutcomeFx = Effect.fn("applyItemOutcomeFx")(function* ({
	drop,
	overflow,
	origin,
	runtime,
	visitedMerges,
}: applyItemOutcomeFx.Props) {
	// Conditions retain the owner's origin; only placement uses the addressed Board.
	const usesRandomBoardPlacement = drop.placement === PlacementSchema.enum.Random;
	const destination = yield* resolveDropPlacementFx({
		destination: drop.destination,
		origin,
		position: drop.position,
		placement: drop.placement,
		runtime,
	});
	const placementOrigin = destination.origin;
	const destinationRuntime = destination.runtime;
	const placement: ItemPlacementState = {
		draft: destinationRuntime,
		results: [],
		discarded: [],
	};
	let quantity = drop.quantity;
	if (usesRandomBoardPlacement) {
		const item = yield* resolveItemFx({
			itemUid: drop.itemUid,
		});
		// Bound individual random origins by canonical Board capacity before any draws or IDs.
		yield* assertDropPlacementCapacityFx({
			drop,
			item,
			origin: placementOrigin,
			runtime: destinationRuntime,
		}).pipe(
			Effect.catchTag("PlacementUnavailableError", (error) => {
				if (
					overflow !== "discard" ||
					!isMatching(
						{
							reason: PlacementUnavailableError.Reason.BoardFull,
						},
						error,
					)
				)
					return Effect.fail(error);
				return Effect.sync(() => {
					quantity -= error.remainingQuantity;
					placement.discarded.push({
						itemUid: drop.itemUid,
						quantity: error.remainingQuantity,
						reason: error.reason,
					});
				});
			}),
		);
	}
	const resolvedDrop = usesRandomBoardPlacement
		? {
				...drop,
				quantity: 1,
			}
		: drop;
	while (quantity > 0) {
		const props = {
			drop: resolvedDrop,
			origin: placementOrigin,
			runtime: placement.draft,
		};
		const planned =
			overflow === "discard"
				? yield* planBestEffortDropPlacementFx(props)
				: {
						plan: yield* planDropPlacementFx(props),
						discarded: [],
					};
		placement.draft = applyPlacementPlanFn({
			plan: planned.plan,
			runtime: placement.draft,
		});
		placement.results.push(planned.plan);
		placement.discarded.push(...planned.discarded);
		quantity -= resolvedDrop.quantity;
	}

	const plan = {
		spawn: placement.results.flatMap(({ spawn }) => spawn),
	} satisfies PlacementPlan;
	const merged =
		drop.position === undefined
			? {
					runtime: placement.draft,
					facts: [],
				}
			: yield* applyPositionedItemMergesFx({
					placement: plan,
					origin: placementOrigin,
					runtime: placement.draft,
					visitedMerges,
				});
	return [
		plan,
		merged.runtime,
		placement.discarded,
		[
			...destination.facts,
			...merged.facts,
		],
	] as const;
});
