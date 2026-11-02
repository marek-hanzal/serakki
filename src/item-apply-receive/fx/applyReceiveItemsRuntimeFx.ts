import { Effect, Result as EffectResult } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";
import { retainBlockedMoveSelectionFx } from "~/item-move/fx/retainBlockedMoveSelectionFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import { CrossSpaceBoardOperationError } from "~/item-location/error/CrossSpaceBoardOperationError";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { InteractionSameItemError } from "~/item-apply-receive/error/InteractionSameItemError";
import { applyInteractionRuntimeFx } from "~/item-apply-receive/fx/applyInteractionRuntimeFx";
import { makeInteractionRandomFx } from "~/item-apply-receive/fx/makeInteractionRandomFx";
import { resolveInteractionRuleFx } from "~/item-apply-receive/fx/resolveInteractionRuleFx";
import { readInteractionVisitKeyFn } from "~/item-apply-receive/fn/readInteractionVisitKeyFn";

export namespace applyReceiveItemsRuntimeFx {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		/** Original lock snapshot, before hold release or any rejected interaction effects. */
		readonly rollbackRuntime: RuntimeSchema.Type;
		readonly source: BoardRuntimeItemSchema.Type;
		readonly target: BoardRuntimeItemSchema.Type;
	}
	export interface Result {
		readonly event: Extract<
			GameEventSchema.Type,
			{
				type: "item:interacted";
			}
		>;
		readonly sourceBefore: BoardRuntimeItemSchema.Type;
		readonly targetBefore: BoardRuntimeItemSchema.Type;
		readonly sourceAfter?: BoardRuntimeItemSchema.Type;
		readonly targetAfter?: BoardRuntimeItemSchema.Type;
	}
	export type Receipt = readonly [
		EffectResult.Result<Result, MoveBlockedError | ItemOutcomeInteractionUnavailableError>,
		RuntimeSchema.Type,
		readonly EngineFact[],
	];
}

/** Applies one directional interaction to participants admitted in the caller's current atomic draft. */
export const applyReceiveItemsRuntimeFx = Effect.fn("applyReceiveItemsRuntimeFx")(
	function* ({ runtime, source, target }: applyReceiveItemsRuntimeFx.Props) {
		if (source.id === target.id)
			return yield* Effect.fail(
				new InteractionSameItemError({
					itemId: source.id,
				}),
			);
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
		} satisfies applyReceiveItemsRuntimeFx.Result["event"];
		const sourceAfter = nextRuntime.items.find(
			(item): item is BoardRuntimeItemSchema.Type =>
				item.id === source.id && item.location.scope === LocationScopeEnumSchema.enum.Board,
		);
		const targetAfter = nextRuntime.items.find(
			(item): item is BoardRuntimeItemSchema.Type =>
				item.id === target.id && item.location.scope === LocationScopeEnumSchema.enum.Board,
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
		} satisfies applyReceiveItemsRuntimeFx.Result;

		return [
			result,
			nextRuntime,
			[
				event,
				...interactionTransition.facts,
			],
		] as const;
	},
	(attemptFx, { rollbackRuntime }) => {
		const retainBlockedFx = (
			error: MoveBlockedError | ItemOutcomeInteractionUnavailableError,
		) =>
			retainBlockedMoveSelectionFx({
				runtime: rollbackRuntime,
				error,
			}).pipe(
				Effect.map(
					(selected): applyReceiveItemsRuntimeFx.Receipt => [
						EffectResult.fail(error),
						selected,
						[],
					],
				),
			);
		return attemptFx.pipe(
			Effect.map(
				([result, runtime, facts]): applyReceiveItemsRuntimeFx.Receipt => [
					EffectResult.succeed(result),
					runtime,
					facts,
				],
			),
			Effect.catchTags({
				MoveBlockedError: retainBlockedFx,
				ItemOutcomeInteractionUnavailableError: retainBlockedFx,
			}),
		);
	},
);
