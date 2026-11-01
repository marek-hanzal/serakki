import { Effect } from "effect";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { evaluateLineFx } from "~/production-line/fx/evaluateLineFx";
import { ReactionEvaluationError } from "~/reaction/error/ReactionEvaluationError";
import type { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";
import { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";

export namespace readItemReactionsFx {
	export interface Props {
		readonly item: ItemSchema.Type;
		readonly owner?: RuntimeItemSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export interface Candidate {
		readonly line: Extract<
			ItemLineUse,
			{
				type: "reaction";
			}
		>;
		readonly enableTitle: string;
		readonly disableTitle: string;
		/** Requirements only; this does not predict an Outcome or dispatch a Reaction. */
		readonly requirements?: evaluateLineFx.Result;
	}

	export interface Reaction {
		readonly uid: string;
		readonly title: string;
		readonly conditionTitle: string;
		readonly observation?: evaluateConditionFx.Result;
		readonly status?: ReactionStateSchema.Type["status"] | "sleeping";
		readonly candidates: readonly Candidate[];
	}
}

/** Definition previews invent no live context; live reads share the engine's pinned world-input projection. */
export const readItemReactionsFx = Effect.fn("readItemReactionsFx")(function* ({
	item,
	owner,
	runtime,
}: readItemReactionsFx.Props) {
	const uses = readItemLineUsesFn({
		item,
	}).filter((line) => line.type === "reaction");
	const context =
		owner === undefined || owner.location.scope === "stack"
			? undefined
			: yield* readItemPhysicalContextFx({
					item: owner,
					runtime,
				});
	const reactions: readItemReactionsFx.Reaction[] = [];
	for (const reaction of item.reactions ?? []) {
		const condition = item.conditions.find(({ uid }) => uid === reaction.conditionUid);
		if (condition === undefined)
			return yield* new ConditionEvaluationError({
				definitionsUid: item.uid,
				conditionUid: reaction.conditionUid,
				reason: "missing-condition",
			});
		const observation =
			context === undefined || owner === undefined
				? undefined
				: yield* evaluateConditionFx({
						conditionUid: reaction.conditionUid,
						definitions: item,
						subjectItemId: owner.id,
						origin: context.origin,
					}).pipe(
						Effect.provideService(RuntimeFx, {
							read: Effect.succeed(runtime),
						}),
					);
		const candidates: readItemReactionsFx.Candidate[] = [];
		for (const { lineUid } of reaction.lines) {
			const line = uses.find(
				(line) => line.sourceUid === reaction.uid && line.lineUid === lineUid,
			);
			if (line === undefined)
				return yield* new ReactionEvaluationError({
					itemId: owner?.id ?? item.uid,
					reactionUid: reaction.uid,
					reason: "missing-line",
				});
			candidates.push({
				line,
				enableTitle:
					item.conditions.find(({ uid }) => uid === line.enable)?.title ?? line.enable,
				disableTitle:
					item.conditions.find(({ uid }) => uid === line.disable)?.title ?? line.disable,
				requirements:
					context === undefined || owner === undefined
						? undefined
						: yield* evaluateLineFx({
								definitions: item,
								line,
								ownerItemId: owner.id,
								executionUid: line.uid,
								origin: context.origin,
								runtime,
								materialSource: "world",
							}),
			});
		}
		reactions.push({
			uid: reaction.uid,
			title: reaction.title,
			conditionTitle: condition.title,
			observation,
			status:
				owner?.location.scope === "stack"
					? "sleeping"
					: owner?.reactions?.[reaction.uid]?.status,
			candidates,
		});
	}
	return reactions;
});
