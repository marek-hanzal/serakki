import { canUseInteractionCountersFn } from "./canUseInteractionCountersFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readInteractionSubjectsFn } from "./readInteractionSubjectsFn";
import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
const readOutcomeConditionUidsFn = (
	outcome: ProductionDraft.OutcomeTable | ProductionDraft.Interval | undefined,
): readonly string[] =>
	[
		match(outcome)
			.with(
				{
					available: P.string,
				},
				({ available }) => available,
			)
			.otherwise(() => undefined),
		...readOutcomeSetsFn(
			match(outcome)
				.with(
					P.select({
						type: P.not(undefined),
					}),
					(outcome) => outcome,
				)
				.otherwise(() => undefined),
		).flatMap((set) => [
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
				]),
			),
		]),
	].filter((uid) => uid !== undefined);

export namespace readItemConditionSubjectsFn {
	export type Definition = {
		readonly production?: {
			readonly lines: readonly ProductionDraft.Production[];
		};
	} & Pick<ItemSchema.Type, "uid" | "groups" | "artwork" | "counters"> & {
			readonly interval?: ProductionDraft.Interval[];
			readonly interactions?: readonly ProductionDraft.Interaction[];
		};
}

/** Self follows every actual consumer; Counter access additionally requires every use to permit it. A dormant Condition has no subject. */
export const readItemConditionSubjectsFn = <Item extends readItemConditionSubjectsFn.Definition>({
	item,
	items,
	conditionUid: boundConditionUid,
}: {
	readonly item: Item;
	readonly items: readonly Item[];
	readonly conditionUid: string;
}): {
	readonly subjects: readonly Item[];
	readonly countersAllowed: boolean;
} => {
	const subjects = new Map<string, Item>();
	let countersAllowed = true;
	const addSubjectsFn = (candidates: readonly Item[]) => {
		for (const subject of candidates) subjects.set(subject.uid, subject);
	};
	for (const use of item.production?.lines ?? []) {
		if (
			use.available !== boundConditionUid &&
			use.runWhile !== boundConditionUid &&
			!readOutcomeConditionUidsFn(use.outcome).includes(boundConditionUid)
		)
			continue;
		addSubjectsFn([
			item,
		]);
	}
	for (const { interaction, branch, outcome } of readInteractionOutcomeEntriesFn(item)) {
		if (!readOutcomeConditionUidsFn(outcome).includes(boundConditionUid)) continue;
		countersAllowed &&= canUseInteractionCountersFn({
			interaction,
			branch,
		});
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
		readTimerOutcomeEntriesFn(item).some(({ outcome }) =>
			readOutcomeConditionUidsFn(outcome).includes(boundConditionUid),
		) ||
		(item.artwork.alternatives ?? []).some(
			({ conditionUid }) => conditionUid === boundConditionUid,
		) ||
		(item.production?.lines ?? []).some(({ visible }) => visible === boundConditionUid)
	)
		subjects.set(item.uid, item);
	return {
		subjects: [
			...subjects.values(),
		],
		countersAllowed,
	};
};
