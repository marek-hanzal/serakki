import { Effect } from "effect";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { CrossSpaceBoardOperationError } from "~/item-location/error/CrossSpaceBoardOperationError";
import { InteractionSameItemError } from "~/item-apply-receive/error/InteractionSameItemError";
import { applyInteractionRuntimeFx } from "~/item-apply-receive/fx/applyInteractionRuntimeFx";
import { makeInteractionRandomFx } from "~/item-apply-receive/fx/makeInteractionRandomFx";
import { resolveInteractionRuleFx } from "~/item-apply-receive/fx/resolveInteractionRuleFx";
import { readInteractionVisitKeyFn } from "~/item-apply-receive/fn/readInteractionVisitKeyFn";

export namespace applyReceiveItemsRuntimeFx {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		readonly source: RuntimeItemSchema.Type;
		readonly target: RuntimeItemSchema.Type;
	}
	export interface Result {
		readonly event: Extract<
			GameEventSchema.Type,
			{
				type: "item:interacted";
			}
		>;
		readonly sourceBefore: RuntimeItemSchema.Type;
		readonly targetBefore: RuntimeItemSchema.Type;
		readonly sourceAfter?: RuntimeItemSchema.Type;
		readonly targetAfter?: RuntimeItemSchema.Type;
	}
}

/** Applies one directional interaction to participants admitted in the caller's current atomic draft. */
export const applyReceiveItemsRuntimeFx = Effect.fnUntraced(function* ({
	runtime,
	source,
	target,
}: applyReceiveItemsRuntimeFx.Props) {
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
	const sourceAfter = nextRuntime.items.find((item) => item.id === source.id);
	const targetAfter = nextRuntime.items.find((item) => item.id === target.id);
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
});
