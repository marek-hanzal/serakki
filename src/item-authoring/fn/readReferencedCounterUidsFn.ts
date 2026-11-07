import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { match } from "ts-pattern";
import type { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { FormValues } from "~/item-authoring/type/FormValues";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { readInteractionSubjectsFn } from "~/item-definition/fn/readInteractionSubjectsFn";
import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { readItemConditionSubjectsFn } from "~/item-definition/fn/readItemConditionSubjectsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
import { readReactionOutcomeEntriesFn } from "~/reaction/fn/readReactionOutcomeEntriesFn";
import { readItemAuthoringPopulationFn } from "~/item-authoring/fn/readItemAuthoringPopulationFn";

type CounterReference = {
	readonly target: ExactItemTargetSchema.Type;
	readonly counterUid: string;
};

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
	const markFn = ({ target, counterUid }: CounterReference, isSelfFn: () => boolean) => {
		if (!remaining.has(counterUid)) return;
		const matches = match(target)
			.with(
				{
					type: "self",
				},
				isSelfFn,
			)
			.with(
				{
					type: "query",
				},
				({ itemUid }) => itemUid === draft.uid,
			)
			.exhaustive();
		if (matches) markCounterFn(counterUid);
	};
	const readOutcomesFn = (
		plan: ProductionDraft.OutcomeTable | undefined,
		isSelfFn: () => boolean,
	) => {
		for (const set of readOutcomeSetsFn(plan))
			for (const roll of readOutcomeRollsFn(set))
				for (const outcome of roll.outcome)
					if (outcome.type === "counter") markFn(outcome, isSelfFn);
	};
	const readLineFn = (
		line: Pick<ProductionDraft.Line, "input" | "outcome">,
		isSelfFn: () => boolean,
	) => {
		for (const input of line.input) if (input.type === "counter") markFn(input, isSelfFn);
		readOutcomesFn(line.outcome, isSelfFn);
	};
	for (const item of items) {
		for (const { uid: conditionUid, root } of item.conditions) {
			const counterUids = readConditionNodesFn(root)
				.flatMap(({ node }) =>
					node.type === "counter"
						? [
								node.counterUid,
							]
						: [],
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
			readOutcomesFn(outcome, () => item.uid === draft.uid);
		for (const { interaction, branch, outcome } of readInteractionOutcomeEntriesFn(item))
			readOutcomesFn(outcome, () =>
				readInteractionSubjectsFn({
					item,
					items,
					interaction,
					branch,
				}).some(({ uid }) => uid === draft.uid),
			);
		for (const use of readItemLineUsesFn({
			item,
		}))
			readLineFn(use, () =>
				readItemLineSubjectsFn({
					item,
					items,
					lineUid: use.lineUid,
					executionUid: use.uid,
				}).some(({ uid }) => uid === draft.uid),
			);
		if (remaining.size === 0) return referenced;
	}
	for (const space of config.spaces) {
		for (const { outcome } of [
			...readTimerOutcomeEntriesFn(space),
			...readReactionOutcomeEntriesFn(space),
		])
			readOutcomesFn(outcome, () => false);
		for (const { line } of readSpaceLineEntriesFn(space)) readLineFn(line, () => false);
		if (remaining.size === 0) break;
	}
	return referenced;
};
