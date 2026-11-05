import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { selectDropTargetFn } from "~/outcome/fn/selectDropTargetFn";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { resolveDropPlacementFx } from "./resolveDropPlacementFx";
import { Effect } from "effect";
import { match } from "ts-pattern";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { applyPlacementPlanFn } from "~/item-placement/fn/applyPlacementPlanFn";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { planDropPlacementFx } from "~/item-placement/fx/planDropPlacementFx";
import { assertDropPlacementCapacityFx } from "~/item-placement/fx/assertDropPlacementCapacityFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { applyPositionedItemInteractionsFx } from "./applyPositionedItemInteractionsFx";
import { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";

export namespace applyItemOutcomeFx {
	export interface Props {
		readonly drop: ResolvedOutcome.Item;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly visitedInteractions?: ReadonlySet<string>;
	}
}

/** Item settlement requires capacity for the complete authored quantity. */
export const applyItemOutcomeFx = Effect.fnUntraced(function* ({
	drop,
	origin,
	runtime,
	visitedInteractions,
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
						destination: drop.destination,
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
		.with(
			{
				type: "position",
			},
			(destination) =>
				Effect.succeed({
					runtime,
					target: undefined,
					destination,
					facts: [],
				}),
		)
		.otherwise((target) =>
			Effect.succeed({
				runtime,
				target,
				destination: drop.destination,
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
		destination: prepared.destination,
		origin: target?.location ?? origin,
		placement: drop.placement,
		runtime: prepared.runtime,
	});
	const placementOrigin = destination.origin;
	const destinationRuntime = destination.runtime;
	const interactionTarget =
		selected ??
		(prepared.destination?.type !== "position"
			? undefined
			: destinationRuntime.items.find(
					(item): item is BoardRuntimeItemSchema.Type =>
						item.location.scope === "board" &&
						isSameGridLocationFn({
							left: item.location,
							right: placementOrigin,
						}),
				));
	let draft = destinationRuntime;
	const results: PlacementPlan[] = [];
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
		});
	}
	const resolvedDrop = usesRandomBoardPlacement
		? {
				...drop,
				quantity: 1,
			}
		: drop;
	while (quantity > 0) {
		const planned = yield* planDropPlacementFx({
			drop: resolvedDrop,
			origin: placementOrigin,
			runtime: draft,
		});
		draft = applyPlacementPlanFn({
			plan: planned,
			runtime: draft,
		});
		results.push(planned);
		quantity -= resolvedDrop.quantity;
	}

	const plan = {
		spawn: results.flatMap(({ spawn }) => spawn),
	} satisfies PlacementPlan;
	const interacted =
		interactionTarget === undefined
			? {
					runtime: draft,
					facts: [],
				}
			: yield* applyPositionedItemInteractionsFx({
					placement: plan,
					target: interactionTarget,
					runtime: draft,
					visitedInteractions,
				});
	return [
		plan,
		interacted.runtime,
		[
			...prepared.facts,
			...destination.facts,
			...interacted.facts,
		],
	] as const;
});
