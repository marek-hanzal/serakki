import { match } from "ts-pattern";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { readReactionLineEntriesFn } from "~/reaction/fn/readReactionLineEntriesFn";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";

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
		readonly interval?: readTimerLinesFn.Action<Candidate<Outcome>>;
		readonly lifetime?: readTimerLinesFn.Action<Candidate<Outcome>>;
		readonly reactions?: readonly (Pick<ReactionSchema.Type, "uid" | "title" | "conditionUid"> &
			readReactionLineEntriesFn.Action<Candidate<Outcome>>)[];
		readonly interactions?: readonly (Omit<InteractionSchema.Type, "dragged" | "receiver"> & {
			readonly dragged?: readInteractionLinesFn.Branch<Candidate<Outcome>>;
			readonly receiver?: readInteractionLinesFn.Branch<Candidate<Outcome>>;
		})[];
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
	for (const type of [
		"interval",
		"lifetime",
	] as const) {
		for (const line of readTimerLinesFn(item, type) ?? []) {
			const context = match(type)
				.with(
					"interval",
					() =>
						({
							type: "interval",
							trigger: "clock-interval",
						}) satisfies {
							type: "interval";
							trigger: "clock-interval";
						},
				)
				.with(
					"lifetime",
					() =>
						({
							type: "lifetime",
							trigger: "item-termination",
							terminationCause: "expired",
						}) satisfies {
							type: "lifetime";
							trigger: "item-termination";
							terminationCause: "expired";
						},
				)
				.exhaustive();
			executions.push({
				...line,
				available: line.available,
				uid: readItemLineUseUidFn({
					type,
					uid: line.uid,
				}),
				lineUid: line.uid,
				...context,
				sourceUid: line.uid,
				runtimeMs: 0 as const,
				default: false as const,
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
	for (const interaction of item.interactions ?? []) {
		for (const branch of [
			"dragged",
			"target",
		] as const) {
			for (const line of readInteractionLinesFn(
				branch === "dragged" ? interaction.dragged : interaction.receiver,
			)) {
				const lineUid = line.uid;
				executions.push({
					...line,
					uid: readItemLineUseUidFn({
						type: "interaction",
						uid: interaction.uid,
						branch,
						lineUid,
					}),
					lineUid,
					available: line.available,
					type: "interaction",
					sourceUid: interaction.uid,
					trigger: "interaction",
					interactionOn: interaction.on,
					interactionBranch: branch,
				});
			}
		}
	}
	return executions;
};
