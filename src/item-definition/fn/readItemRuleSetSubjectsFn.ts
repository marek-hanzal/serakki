import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUsesFn } from "./readItemLineUsesFn";
import { readItemLineSubjectsFn } from "./readItemLineSubjectsFn";
const readLineConditionUidsFn = (line: LineSchema.Type): readonly string[] =>
	[
		...readOutcomeSetsFn(line.outcome).flatMap((set) => [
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

/** A shared predicate may bind Self to several definitions; every authored use must be valid. */
export const readItemRuleSetSubjectsFn = ({
	item,
	items,
	ruleSetUid,
}: {
	readonly item: ItemSchema.Type;
	readonly items: readonly ItemSchema.Type[];
	readonly ruleSetUid: string;
}): readonly ItemSchema.Type[] => {
	const subjects = new Map<string, ItemSchema.Type>();
	for (const condition of item.conditions.filter(({ ruleSets }) =>
		ruleSets.some(({ uid }) => uid === ruleSetUid),
	)) {
		const bound: ItemSchema.Type[] = [];
		for (const line of [
			...item.lines,
			...(item.production?.lines ?? []).map(({ line }) => line),
		]) {
			if (readLineConditionUidsFn(line).includes(condition.uid))
				bound.push(
					...readItemLineSubjectsFn({
						item,
						lineUid: line.uid,
						items,
					}),
				);
		}
		for (const use of readItemLineUsesFn({
			item,
		})) {
			if (use.available !== condition.uid) continue;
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
			(item.interactions ?? []).some(({ available }) => available === condition.uid) ||
			(item.artwork.alternatives ?? []).some(
				({ conditionUid }) => conditionUid === condition.uid,
			) ||
			(item.reactions ?? []).some(({ conditionUid }) => conditionUid === condition.uid) ||
			[
				...(item.production?.lines ?? []),
				...(item.counters ?? []),
			].some(({ influences }) =>
				(influences ?? []).some(({ conditionUid }) => conditionUid === condition.uid),
			) ||
			(item.production?.lines ?? []).some(({ visible }) => visible === condition.uid)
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
