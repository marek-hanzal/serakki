import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { selectDropTargetFn } from "~/outcome/fn/selectDropTargetFn";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { resolveDropPlacementFx } from "./resolveDropPlacementFx";
import { Effect } from "effect";
import { isMatching, match } from "ts-pattern";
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
import { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";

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
	const prepared = yield* match(drop.target)
		.with(
			{
				type: "space",
			},
			(target) =>
				Effect.gen(function* () {
					const destination = yield* resolveSpaceInstanceFx({
						runtime,
						spaceUid: target.spaceUid,
					});
					if (destination === undefined)
						return yield* new DropDestinationUnavailableError({
							reason: "missing-target",
						});
					return {
						runtime: destination.runtime,
						target: selectDropTargetFn({
							candidates: destination.runtime.items.filter(
								(item) =>
									item.location.scope === "board" &&
									item.location.space === destination.space &&
									matchesItemSelectorFn({
										item: item.item,
										selector: target.selector,
									}),
							),
						}),
						facts:
							destination.initialization === undefined
								? []
								: [
										{
											type: "space:rebuilt",
											effect: destination.initialization,
										} satisfies EngineFact,
									],
					};
				}),
		)
		.otherwise((target) =>
			Effect.succeed({
				runtime,
				target,
				facts: [],
			}),
		);
	if (prepared.target === null)
		return yield* new DropDestinationUnavailableError({
			reason: "missing-target",
		});
	const target = prepared.target;
	const selected =
		target === undefined
			? undefined
			: prepared.runtime.items.find(
					(item): item is BoardRuntimeItemSchema.Type =>
						item.id === target.itemId &&
						item.item.uid === target.itemUid &&
						item.location.scope === "board" &&
						isSameGridLocationFn({
							left: item.location,
							right: target.location,
						}),
				);
	if (
		target !== undefined &&
		(selected === undefined ||
			!Object.hasOwn(prepared.runtime.spaceUidByInstance, target.location.space))
	)
		return yield* new DropDestinationUnavailableError({
			reason: "changed-target",
			targetItemId: target.itemId,
		});
	const destination = yield* resolveDropPlacementFx({
		destination: drop.destination,
		origin: target?.location ?? origin,
		position: drop.position,
		placement: drop.placement,
		runtime: prepared.runtime,
	});
	const placementOrigin = destination.origin;
	const destinationRuntime = destination.runtime;
	const mergeTarget =
		selected ??
		(drop.position === undefined
			? undefined
			: destinationRuntime.items.find(
					(item): item is BoardRuntimeItemSchema.Type =>
						item.location.scope === "board" &&
						isSameGridLocationFn({
							left: item.location,
							right: placementOrigin,
						}),
				));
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
		mergeTarget === undefined
			? {
					runtime: placement.draft,
					facts: [],
				}
			: yield* applyPositionedItemMergesFx({
					placement: plan,
					target: mergeTarget,
					runtime: placement.draft,
					visitedMerges,
				});
	return [
		plan,
		merged.runtime,
		placement.discarded,
		[
			...prepared.facts,
			...destination.facts,
			...merged.facts,
		],
	] as const;
});
