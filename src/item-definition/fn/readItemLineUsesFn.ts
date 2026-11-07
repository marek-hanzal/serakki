import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { readReactionLineEntriesFn } from "~/reaction/fn/readReactionLineEntriesFn";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";

type OwnedLine<Entry, Outcome> = Omit<Entry, "outcome"> & {
	readonly outcome?: Outcome;
};

type Candidate<Outcome> = OwnedLine<WeightedLinesSchema.Candidate, Outcome>;

export namespace readItemLineUsesFn {
	export interface Definition<Outcome> {
		readonly production?: {
			readonly defaultLineUid?: ProductionLineSchema.Type["uid"];
			readonly lines: readonly OwnedLine<ProductionLineSchema.Type, Outcome>[];
		};
		readonly interval?: readonly ({
			readonly uid: string;
		} & readTimerLinesFn.Action<Candidate<Outcome>>)[];
		readonly reactions?: readonly (Pick<ReactionSchema.Type, "uid" | "title" | "conditionUid"> &
			readReactionLineEntriesFn.Action<Candidate<Outcome>>)[];
	}
}

/** Projects each consumer's owned recipe without sharing its runtime bucket. */
export const readItemLineUsesFn = <Outcome = LineSchema.Type["outcome"]>({
	item,
}: {
	readonly item: readItemLineUsesFn.Definition<Outcome>;
}) => {
	const executions: ItemLineUse<Outcome>[] = [];
	const production = item.production;
	for (const line of production?.lines ?? []) {
		executions.push({
			...line,
			default: line.uid === production?.defaultLineUid,
			uid: readItemLineUseUidFn({
				type: "production",
				uid: line.uid,
			}),
			lineUid: line.uid,
			type: "production",
			sourceUid: line.uid,
			trigger: "manual",
		});
	}
	for (const timer of item.interval ?? []) {
		for (const line of readTimerLinesFn(timer) ?? []) {
			executions.push({
				...line,
				available: line.available,
				uid: readItemLineUseUidFn({
					type: "interval",
					uid: timer.uid,
					lineUid: line.uid,
				}),
				lineUid: line.uid,
				type: "interval",
				sourceUid: timer.uid,
				trigger: "clock-interval",
				runtimeMs: 0,
				default: false,
				ui: "simple",
			});
		}
	}
	for (const reaction of item.reactions ?? []) {
		if (reaction.type === "sequence") continue;
		for (const line of reaction.lines) {
			const lineUid = line.uid;
			executions.push({
				...line,
				uid: readItemLineUseUidFn({
					type: "reaction",
					uid: reaction.uid,
					lineUid,
				}),
				lineUid,
				available: line.available,
				type: "reaction",
				sourceUid: reaction.uid,
				trigger: "condition",
				conditionUid: reaction.conditionUid,
				reactionTitle: reaction.title,
			});
		}
	}

	return executions;
};
