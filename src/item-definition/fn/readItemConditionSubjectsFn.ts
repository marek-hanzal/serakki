import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readItemLineUsesFn } from "./readItemLineUsesFn";
import { readItemLineSubjectsFn } from "./readItemLineSubjectsFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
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
		Pick<ItemSchema.Type, "uid" | "groups" | "conditions" | "artwork" | "counters"> & {
			readonly interval?: ProductionDraft.Interval;
			readonly lifetime?: ProductionDraft.Lifetime;
		};
}

/** A shared predicate may bind Self to several definitions; every authored use must be valid. */
export const readItemConditionSubjectsFn = <Item extends readItemConditionSubjectsFn.Definition>({
	item,
	items,
	conditionUid,
}: {
	readonly item: Item;
	readonly items: readonly Item[];
	readonly conditionUid: string;
}): readonly Item[] => {
	const subjects = new Map<string, Item>();
	for (const condition of item.conditions.filter(({ uid }) => uid === conditionUid)) {
		const bound: Item[] = [];
		for (const use of readItemLineUsesFn({
			item,
		})) {
			if (
				use.available !== condition.uid &&
				!readOutcomeConditionUidsFn(use.outcome).includes(condition.uid)
			)
				continue;
			bound.push(
				...readItemLineSubjectsFn({
					item,
					lineUid: use.lineUid,
					executionUid: use.uid,
					items,
				}),
			);
		}
		if (
			// biome-ignore lint/plugin/review-long-condition: Condition membership is a union of independent consumer fields. Short-circuit once any field binds the exact Condition UID.
			(item.interactions ?? []).some(({ available }) => available === condition.uid) ||
			readTimerOutcomeEntriesFn(item).some(({ outcome }) =>
				readOutcomeConditionUidsFn(outcome).includes(condition.uid),
			) ||
			(item.artwork.alternatives ?? []).some(
				({ conditionUid }) => conditionUid === condition.uid,
			) ||
			(item.reactions ?? []).some(({ conditionUid }) => conditionUid === condition.uid) ||
			(item.production?.lines ?? []).some(
				({ visible, runtimeMs }) =>
					visible === condition.uid ||
					runtimeMs.influences?.some(
						({ conditionUid }) => conditionUid === condition.uid,
					),
			) ||
			(item.counters ?? []).some(
				({ min, max }) =>
					min?.influences?.some(({ conditionUid }) => conditionUid === condition.uid) ||
					max?.influences?.some(({ conditionUid }) => conditionUid === condition.uid),
			)
		)
			bound.push(item);
		for (const subject of bound.length === 0
			? [
					item,
				]
			: bound)
			subjects.set(subject.uid, subject);
	}
	return subjects.size === 0
		? [
				item,
			]
		: [
				...subjects.values(),
			];
};
