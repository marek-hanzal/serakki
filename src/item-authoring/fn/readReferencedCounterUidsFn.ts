import { match, P } from "ts-pattern";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { FormValues } from "~/item-authoring/type/FormValues";
import { readInteractionSubjectsFn } from "~/item-definition/fn/readInteractionSubjectsFn";
import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import { readItemConditionSubjectsFn } from "~/item-definition/fn/readItemConditionSubjectsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
import { readReactionOutcomeEntriesFn } from "~/reaction/fn/readReactionOutcomeEntriesFn";
import { readItemAuthoringPopulationFn } from "~/item-authoring/fn/readItemAuthoringPopulationFn";

/** Checks exact Counter namespaces in the draft and in the other accepted definitions. */
export const readReferencedCounterUidsFn = (config: GameConfig, draft: FormValues) => {
	const remaining = new Set(draft.counters.map(({ uid }) => uid));
	const referenced = new Set<string>();
	if (remaining.size === 0) return referenced;

	const items = readItemAuthoringPopulationFn(config.itemById.values(), draft);
	const markCounterFn = (counterUid: string) => {
		remaining.delete(counterUid);
		referenced.add(counterUid);
	};
	const markFn = (counterUid: string, isSelfFn: () => boolean) => {
		if (remaining.has(counterUid) && isSelfFn()) markCounterFn(counterUid);
	};
	const readOutcomesFn = (
		plan: ProductionDraft.OutcomeTable | undefined,
		isSelfFn: () => boolean,
	) => {
		for (const set of readOutcomeSetsFn(plan))
			for (const roll of readOutcomeRollsFn(set))
				for (const outcome of roll.outcome)
					match(outcome)
						.with(
							{
								type: "counter",
								counterUid: P.select(),
							},
							(counterUid) => markFn(counterUid, isSelfFn),
						)
						.otherwise(() => undefined);
	};
	const readLineFn = (
		line: Pick<ProductionDraft.Line, "input" | "outcome">,
		isSelfFn: () => boolean,
	) => {
		for (const input of line.input)
			match(input)
				.with(
					{
						type: "counter",
						counterUid: P.select(),
					},
					(counterUid) => markFn(counterUid, isSelfFn),
				)
				.otherwise(() => undefined);
		readOutcomesFn(line.outcome, isSelfFn);
	};
	for (const item of items) {
		for (const { uid: conditionUid, root } of item.conditions) {
			const counterUids = readConditionNodesFn(root)
				.flatMap(({ node }) =>
					match(node)
						.with(
							{
								type: "counter",
								counterUid: P.select(),
							},
							(counterUid) => [
								counterUid,
							],
						)
						.otherwise(() => []),
				)
				.filter((uid) => remaining.has(uid));
			if (counterUids.length === 0) continue;
			const usesCounterOnDraft = readItemConditionSubjectsFn({
				item,
				items,
				conditionUid,
			}).some(({ uid }) => uid === draft.uid);
			if (usesCounterOnDraft) counterUids.forEach(markCounterFn);
		}
		for (const { outcome } of [
			...readTimerOutcomeEntriesFn(item),
			...readReactionOutcomeEntriesFn(item),
		])
			readOutcomesFn(
				match(outcome)
					.with(
						P.select({
							type: P.not(undefined),
						}),
						(outcome) => outcome,
					)
					.otherwise(() => undefined),
				() => item.uid === draft.uid,
			);
		for (const { interaction, branch, outcome } of readInteractionOutcomeEntriesFn(item))
			readOutcomesFn(outcome, () =>
				readInteractionSubjectsFn({
					item,
					items,
					interaction,
					branch,
				}).some(({ uid }) => uid === draft.uid),
			);
		for (const use of item.production?.lines ?? [])
			readLineFn(use, () =>
				[
					item,
				].some(({ uid }) => uid === draft.uid),
			);
		if (remaining.size === 0) return referenced;
	}
	return referenced;
};
