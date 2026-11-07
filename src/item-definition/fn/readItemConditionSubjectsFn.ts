import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readItemLineUsesFn } from "./readItemLineUsesFn";
import { readItemLineSubjectsFn } from "./readItemLineSubjectsFn";
import { readInteractionSubjectsFn } from "./readInteractionSubjectsFn";
import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
import { readReactionOutcomeEntriesFn } from "~/reaction/fn/readReactionOutcomeEntriesFn";
const readOutcomeConditionUidsFn = (
	outcome: ProductionDraft.OutcomeTable | ProductionDraft.DirectOutcomeSequence | undefined,
): readonly string[] =>
	[
		...readOutcomeSetsFn(outcome).flatMap((set) => [
			match(set)
				.with(
					{
						available: P.string,
					},
					({ available }) => available,
				)
				.otherwise(() => undefined),
			...readOutcomeRollsFn(set).flatMap((roll) =>
				roll.outcome.flatMap((outcome) => [
					outcome.available,
					...(outcome.type === "lock"
						? [
								outcome.unlock,
							]
						: []),
				]),
			),
		]),
	].filter((uid) => uid !== undefined);

export namespace readItemConditionSubjectsFn {
	export type Definition = readItemLineUsesFn.Definition<ProductionDraft.OutcomeTable> &
		Pick<ItemSchema.Type, "uid" | "groups" | "artwork" | "counters"> & {
			readonly interval?: ProductionDraft.Interval;
			readonly lifetime?: ProductionDraft.Lifetime;
			readonly reactions?: readonly ProductionDraft.Reaction[];
			readonly interactions?: readonly ProductionDraft.Interaction[];
		};
}

/** Self follows the Condition's consumers. A dormant Condition has no subject. */
export const readItemConditionSubjectsFn = <Item extends readItemConditionSubjectsFn.Definition>({
	item,
	items,
	conditionUid: boundConditionUid,
}: {
	readonly item: Item;
	readonly items: readonly Item[];
	readonly conditionUid: string;
}): readonly Item[] => {
	const subjects = new Map<string, Item>();
	const addSubjectsFn = (candidates: readonly Item[]) => {
		for (const subject of candidates) subjects.set(subject.uid, subject);
	};
	for (const use of readItemLineUsesFn({
		item,
	})) {
		if (
			use.available !== boundConditionUid &&
			!readOutcomeConditionUidsFn(use.outcome).includes(boundConditionUid)
		)
			continue;
		addSubjectsFn(
			readItemLineSubjectsFn({
				item,
				lineUid: use.lineUid,
				executionUid: use.uid,
				items,
			}),
		);
	}
	for (const { interaction, branch, outcome } of readInteractionOutcomeEntriesFn(item)) {
		if (!readOutcomeConditionUidsFn(outcome).includes(boundConditionUid)) continue;
		addSubjectsFn(
			readInteractionSubjectsFn({
				item,
				items,
				interaction,
				branch,
			}),
		);
	}
	if (
		// biome-ignore lint/plugin/review-long-condition: Condition membership is a union of independent consumer fields. Short-circuit once any field binds the exact Condition UID.
		(item.interactions ?? []).some(({ available }) => available === boundConditionUid) ||
		[
			...readTimerOutcomeEntriesFn(item),
			...readReactionOutcomeEntriesFn(item),
		].some(({ outcome }) => readOutcomeConditionUidsFn(outcome).includes(boundConditionUid)) ||
		(item.artwork.alternatives ?? []).some(
			({ conditionUid }) => conditionUid === boundConditionUid,
		) ||
		(item.reactions ?? []).some(({ conditionUid }) => conditionUid === boundConditionUid) ||
		(item.production?.lines ?? []).some(
			({ visible, runtimeMs }) =>
				visible === boundConditionUid ||
				runtimeMs.influences?.some(
					({ conditionUid }) => conditionUid === boundConditionUid,
				),
		) ||
		(item.counters ?? []).some(
			({ min, max }) =>
				min?.influences?.some(({ conditionUid }) => conditionUid === boundConditionUid) ||
				max?.influences?.some(({ conditionUid }) => conditionUid === boundConditionUid),
		)
	)
		subjects.set(item.uid, item);
	return [
		...subjects.values(),
	];
};
