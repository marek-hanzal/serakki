import { releaseItemMovementHoldRuntimeFx } from "~/item-interaction/fx/releaseItemMovementHoldRuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readBoardSizeFn } from "~/game-runtime/fn/readBoardSizeFn";
import { Array, Data, Effect, Option, pipe } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { ItemLocationConflictError } from "~/item-location/error/ItemLocationConflictError";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { CrossSpaceBoardOperationError } from "~/item-location/error/CrossSpaceBoardOperationError";
import { readGridLocationClaimAtFn } from "~/item-location/fn/readGridLocationClaimAtFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";

class LocationOccupiedError extends Data.TaggedError("LocationOccupiedError")<{
	readonly itemId: IdSchema.Type;
	readonly location: BoardLocationSchema.Type;
}> {}

class InvalidDropLocationError extends Data.TaggedError("InvalidDropLocationError") {}

interface MoveItemProps {
	readonly movementHoldId?: IdSchema.Type;
	readonly itemId: IdSchema.Type;
	readonly location: BoardLocationSchema.Type;
	readonly revision: RevisionSchema.Type;
	readonly expectedLocation?: BoardLocationSchema.Type;
}

interface MoveItemResult {
	readonly item: RuntimeItemSchema.Type;
	readonly previousLocation: BoardLocationSchema.Type;
}

const moveItemFx = Effect.fn("moveItemFx")(function* ({
	itemId,
	location,
	revision,
	expectedLocation,
	movementHoldId,
}: MoveItemProps) {
	return yield* modifyRuntimeFx((currentRuntime) =>
		Effect.gen(function* () {
			const runtime = yield* releaseItemMovementHoldRuntimeFx({
				runtime: currentRuntime,
				itemId: itemId,
				holdId: movementHoldId,
			});
			const runtimeItem = pipe(
				runtime.items,
				Array.findFirst((candidate) => candidate.id === itemId),
				Option.getOrUndefined,
			);
			if (runtimeItem === undefined) {
				return yield* Effect.fail(
					new ItemNotFoundError({
						itemId,
					}),
				);
			}
			yield* assertRevisionFx({
				actualRevision: runtimeItem.revision,
				entityId: runtimeItem.id,
				expectedRevision: revision,
			});
			const item = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeItem));
			if (item === undefined) {
				return yield* Effect.fail(
					new ItemNotOnGridError({
						itemId,
						location: runtimeItem.location,
					}),
				);
			}
			if (
				expectedLocation !== undefined &&
				!isSameGridLocationFn({
					left: item.location,
					right: expectedLocation,
				})
			) {
				return yield* Effect.fail(
					new ItemLocationConflictError({
						itemId,
						expectedLocation,
						actualLocation: item.location,
					}),
				);
			}
			if (
				isSameGridLocationFn({
					left: item.location,
					right: location,
				})
			) {
				return [
					{
						item,
						previousLocation: item.location,
					} satisfies MoveItemResult,
					runtime,
				] as const;
			}
			if (item.location.space !== location.space) {
				return yield* Effect.fail(
					new CrossSpaceBoardOperationError({
						fromSpace: item.location.space,
						toSpace: location.space,
					}),
				);
			}
			const claim = readGridLocationClaimAtFn({
				claims: readGridLocationClaimsFn({
					runtime,
				}).filter((candidate) => candidate.itemId !== itemId),
				location,
			});
			// biome-ignore lint/plugin/review-if-heavy-block: Ordered move guards preserve stale-source, same-cell, cross-Space, occupancy, and bounds outcomes before mutation.
			if (claim !== undefined) {
				return yield* Effect.fail(
					new LocationOccupiedError({
						itemId: claim.itemId,
						location,
					}),
				);
			}
			const config = yield* GameConfigFx;
			const size = readBoardSizeFn({
				runtime,
				config,
				space: location.space,
			});
			if (
				location.position.x < 0 ||
				location.position.y < 0 ||
				location.position.x >= size.width ||
				location.position.y >= size.height
			)
				return yield* Effect.fail(new InvalidDropLocationError());
			const movedItem = yield* reviseRuntimeItemFx({
				item: {
					...item,
					location,
				} satisfies RuntimeItemSchema.Type,
			});
			return [
				{
					item: movedItem,
					previousLocation: item.location,
				} satisfies MoveItemResult,
				{
					...runtime,
					items: runtime.items.map((candidate) =>
						candidate.id === itemId ? movedItem : candidate,
					),
				} satisfies RuntimeSchema.Type,
				[
					{
						type: GameEventEnumSchema.enum.ItemPlaced,
						itemId: movedItem.id,
						itemUid: movedItem.item.uid,
						originItemId: movedItem.id,
						previousLocation: item.location,
						location: movedItem.location,
					} satisfies GameEventSchema.Type,
				],
			] as const;
		}),
	);
});

export namespace commitMoveDropFx {
	export interface Props {
		readonly movementHoldId?: IdSchema.Type;
		readonly sourceItemId: IdSchema.Type;
		readonly sourceRevision: RevisionSchema.Type;
		readonly sourceLocation: BoardLocationSchema.Type;
		readonly targetLocation: BoardLocationSchema.Type;
	}
}

/** Commits one exact empty-slot drop and normalizes its public result. */
export const commitMoveDropFx = Effect.fn("commitMoveDropFx")(function* ({
	sourceItemId,
	sourceRevision,
	sourceLocation,
	targetLocation,
	movementHoldId,
}: commitMoveDropFx.Props) {
	return yield* moveItemFx({
		movementHoldId,
		itemId: sourceItemId,
		revision: sourceRevision,
		expectedLocation: sourceLocation,
		location: targetLocation,
	}).pipe(
		Effect.map(
			(result): DropItemResult => ({
				kind: DropItemResultKind.Move,
				itemId: result.item.id,
				revision: result.item.revision,
				previousLocation: result.previousLocation,
				location: result.item.location,
			}),
		),
		Effect.catchTags({
			ItemMovementHoldConflictError: () =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.StaleSource,
					itemId: sourceItemId,
				}),
			InvalidDropLocationError: () =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.InvalidTarget,
					itemId: sourceItemId,
				}),
			LocationOccupiedError: (error) =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.Occupied,
					itemId: sourceItemId,
					targetItemId: error.itemId,
				}),
			ItemNotFoundError: () =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.StaleSource,
					itemId: sourceItemId,
				}),
			RevisionConflictError: () =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.StaleSource,
					itemId: sourceItemId,
				}),
			ItemLocationConflictError: () =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.StaleSource,
					itemId: sourceItemId,
				}),
			ItemNotOnGridError: () =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.InvalidSource,
					itemId: sourceItemId,
				}),
			CrossSpaceBoardOperationError: () =>
				Effect.succeed({
					kind: DropItemResultKind.Reject,
					reason: DropItemRejectedReason.InvalidTarget,
					itemId: sourceItemId,
				}),
		}),
	);
});
