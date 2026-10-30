import { releaseItemMovementHoldRuntimeFx } from "~/item-interaction/fx/releaseItemMovementHoldRuntimeFx";
import { Effect, Option } from "effect";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import { MergeSameItemError } from "~/item-merge/error/MergeSameItemError";
import { applyMergeRuntimeFx } from "~/item-merge/fx/applyMergeRuntimeFx";
import { makeMergeRandomFx } from "~/item-merge/fx/makeMergeRandomFx";
import { resolveMergeRuleFx } from "~/item-merge/fx/resolveMergeRuleFx";
import { readMergeVisitKeyFn } from "~/item-merge/fn/readMergeVisitKeyFn";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import { CrossSpaceBoardOperationError } from "~/item-location/error/CrossSpaceBoardOperationError";
import { TargetEffectSchema } from "~/item-merge/schema/TargetEffectSchema";

interface MergeItemsProps {
	readonly movementHoldId?: IdSchema.Type;
	readonly sourceItemId: IdSchema.Type;
	readonly sourceRevision: RevisionSchema.Type;
	readonly targetItemId: IdSchema.Type;
	readonly targetRevision: RevisionSchema.Type;
}

type ItemMergedGameEvent = Extract<
	GameEventSchema.Type,
	{
		readonly type: typeof GameEventEnumSchema.enum.ItemMerged;
	}
>;

interface MergeItemsResult {
	readonly event: ItemMergedGameEvent;
	readonly sourceBefore: BoardRuntimeItemSchema.Type;
	readonly targetBefore: BoardRuntimeItemSchema.Type;
	readonly sourceAfter?: BoardRuntimeItemSchema.Type;
	readonly targetAfter?: BoardRuntimeItemSchema.Type;
}

/** Commits one directional merge and returns exact before/after actor identities. */
export const mergeItemsFx = Effect.fn("mergeItemsFx")(function* ({
	sourceItemId,
	sourceRevision,
	targetItemId,
	targetRevision,
	movementHoldId,
}: MergeItemsProps) {
	if (sourceItemId === targetItemId) {
		return yield* Effect.fail(
			new MergeSameItemError({
				itemId: sourceItemId,
			}),
		);
	}

	return yield* modifyRuntimeFx((currentRuntime) =>
		Effect.gen(function* () {
			const runtime = yield* releaseItemMovementHoldRuntimeFx({
				runtime: currentRuntime,
				itemId: sourceItemId,
				holdId: movementHoldId,
			});
			const runtimeSource = yield* readRuntimeItemByIdFx({
				itemId: sourceItemId,
				runtime,
			});
			const runtimeTarget = yield* readRuntimeItemByIdFx({
				itemId: targetItemId,
				runtime,
			});
			yield* assertRevisionFx({
				actualRevision: runtimeSource.revision,
				entityId: runtimeSource.id,
				expectedRevision: sourceRevision,
			});
			yield* assertRevisionFx({
				actualRevision: runtimeTarget.revision,
				entityId: runtimeTarget.id,
				expectedRevision: targetRevision,
			});
			const source = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeSource));
			if (source === undefined) {
				return yield* Effect.fail(
					new ItemNotOnGridError({
						itemId: runtimeSource.id,
						location: runtimeSource.location,
					}),
				);
			}
			const target = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeTarget));
			if (target === undefined) {
				return yield* Effect.fail(
					new ItemNotOnBoardError({
						itemId: runtimeTarget.id,
						location: runtimeTarget.location,
					}),
				);
			}
			if (source.location.space !== target.location.space) {
				return yield* Effect.fail(
					new CrossSpaceBoardOperationError({
						fromSpace: source.location.space,
						toSpace: target.location.space,
					}),
				);
			}

			const resolved = yield* resolveMergeRuleFx({
				source,
				target,
			});
			const mergeTransition = yield* makeMergeRandomFx({
				program: applyMergeRuntimeFx({
					rule: resolved.rule,
					ruleIndex: resolved.index,
					runtime,
					source,
					target,
					visitedMerges: new Set([
						readMergeVisitKeyFn({
							source,
							target,
							rule: resolved.rule,
							ruleIndex: resolved.index,
						}),
					]),
				}),
				rule: resolved.rule,
				ruleIndex: resolved.index,
				source,
				target,
			}).pipe(
				// A direct player merge keeps its original placement failure surface.
				// Move alone interprets transport admission as a rejected candidate.
				Effect.catchTag("MergeTransportUnavailableError", ({ cause }) =>
					Effect.fail(cause),
				),
			);
			const nextRuntime = mergeTransition.runtime;
			const event = {
				type: GameEventEnumSchema.enum.ItemMerged,
				space: source.location.space,
				sourceItemId: source.id,
				sourceItemUid: source.item.uid,
				targetItemId: target.id,
				targetItemUid: target.item.uid,
				action: resolved.rule.action,
				effect: resolved.rule.effect,
				resultItemUid:
					resolved.rule.effect === TargetEffectSchema.enum.Replace ||
					resolved.rule.effect === TargetEffectSchema.enum.Stack
						? resolved.rule.result
						: undefined,
			} satisfies ItemMergedGameEvent;
			const sourceAfter = nextRuntime.items.find(
				(item): item is BoardRuntimeItemSchema.Type =>
					item.id === source.id &&
					item.location.scope === LocationScopeEnumSchema.enum.Board,
			);
			const targetAfter = nextRuntime.items.find(
				(item): item is BoardRuntimeItemSchema.Type =>
					item.id === target.id &&
					item.location.scope === LocationScopeEnumSchema.enum.Board,
			);
			const result = {
				event,
				sourceBefore: source,
				targetBefore: target,
				...(sourceAfter === undefined
					? {}
					: {
							sourceAfter,
						}),
				...(targetAfter === undefined
					? {}
					: {
							targetAfter,
						}),
			} satisfies MergeItemsResult;

			return [
				result,
				nextRuntime,
				[
					event,
					...mergeTransition.facts,
				],
			] as const;
		}),
	);
});
