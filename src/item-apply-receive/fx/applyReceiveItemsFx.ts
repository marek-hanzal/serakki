import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { retainBlockedMoveSelectionFx } from "~/item-move/fx/retainBlockedMoveSelectionFx";
import { releaseItemMovementHoldRuntimeFx } from "~/item-interaction/fx/releaseItemMovementHoldRuntimeFx";
import { Effect, Option, Result } from "effect";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import { InteractionSameItemError } from "~/item-apply-receive/error/InteractionSameItemError";
import { applyInteractionRuntimeFx } from "~/item-apply-receive/fx/applyInteractionRuntimeFx";
import { makeInteractionRandomFx } from "~/item-apply-receive/fx/makeInteractionRandomFx";
import { resolveInteractionRuleFx } from "~/item-apply-receive/fx/resolveInteractionRuleFx";
import { readInteractionVisitKeyFn } from "~/item-apply-receive/fn/readInteractionVisitKeyFn";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import { CrossSpaceBoardOperationError } from "~/item-location/error/CrossSpaceBoardOperationError";

interface ApplyReceiveItemsProps {
	readonly movementHoldId?: IdSchema.Type;
	readonly sourceItemId: IdSchema.Type;
	readonly sourceRevision: RevisionSchema.Type;
	readonly targetItemId: IdSchema.Type;
	readonly targetRevision: RevisionSchema.Type;
}

type ItemInteractedGameEvent = Extract<
	GameEventSchema.Type,
	{
		readonly type: typeof GameEventEnumSchema.enum.ItemInteracted;
	}
>;

interface ApplyReceiveItemsResult {
	readonly event: ItemInteractedGameEvent;
	readonly sourceBefore: BoardRuntimeItemSchema.Type;
	readonly targetBefore: BoardRuntimeItemSchema.Type;
	readonly sourceAfter?: BoardRuntimeItemSchema.Type;
	readonly targetAfter?: BoardRuntimeItemSchema.Type;
}

type InteractionAttemptReceipt = readonly [
	Result.Result<
		ApplyReceiveItemsResult,
		MoveBlockedError | ItemOutcomeInteractionUnavailableError
	>,
	RuntimeSchema.Type,
	readonly EngineFact[],
];

/** Commits one directional interaction and returns exact before/after actor identities. */
export const applyReceiveItemsFx = Effect.fn("applyReceiveItemsFx")(function* ({
	sourceItemId,
	sourceRevision,
	targetItemId,
	targetRevision,
	movementHoldId,
}: ApplyReceiveItemsProps) {
	if (sourceItemId === targetItemId) {
		return yield* Effect.fail(
			new InteractionSameItemError({
				itemId: sourceItemId,
			}),
		);
	}

	const committed = yield* modifyRuntimeFx((currentRuntime) =>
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

			const resolved = yield* resolveInteractionRuleFx({
				source,
				target,
			});
			const interactionTransition = yield* makeInteractionRandomFx({
				program: applyInteractionRuntimeFx({
					rule: resolved.rule,
					ruleIndex: resolved.index,
					runtime,
					source,
					target,
					visitedInteractions: new Set([
						readInteractionVisitKeyFn({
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
			});
			const nextRuntime = interactionTransition.runtime;
			const event = {
				type: GameEventEnumSchema.enum.ItemInteracted,
				space: source.location.space,
				sourceItemId: source.id,
				sourceItemUid: source.item.uid,
				targetItemId: target.id,
				targetItemUid: target.item.uid,
				interactionUid: resolved.rule.uid,
				on: resolved.rule.on,
			} satisfies ItemInteractedGameEvent;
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
			} satisfies ApplyReceiveItemsResult;

			return [
				result,
				nextRuntime,
				[
					event,
					...interactionTransition.facts,
				],
			] as const;
		}).pipe(
			Effect.map(
				([value, next, facts]): InteractionAttemptReceipt =>
					[
						Result.succeed(value),
						next,
						facts,
					] as const,
			),
			Effect.catchTags({
				MoveBlockedError: (error) =>
					Effect.map(
						retainBlockedMoveSelectionFx({
							runtime: currentRuntime,
							error,
						}),
						(selected): InteractionAttemptReceipt =>
							[
								Result.fail(error),
								selected,
								[],
							] as const,
					),
				ItemOutcomeInteractionUnavailableError: (error) =>
					Effect.map(
						retainBlockedMoveSelectionFx({
							runtime: currentRuntime,
							error,
						}),
						(selected): InteractionAttemptReceipt =>
							[
								Result.fail(error),
								selected,
								[],
							] as const,
					),
			}),
		),
	);
	return yield* Effect.fromResult(committed);
});
