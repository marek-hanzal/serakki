import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { match } from "ts-pattern";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { FormValues } from "~/item-authoring/type/FormValues";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { readItemConditionSubjectsFn } from "~/item-definition/fn/readItemConditionSubjectsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";

type CounterReference = {
	readonly target: ExactItemTargetSchema.Type;
	readonly counterUid: string;
};

/** Checks exact Counter namespaces in the draft and in the other accepted definitions. */
export const readReferencedCounterUidsFn = (config: GameConfig, draft: FormValues) => {
	const remaining = new Set(draft.counters.map(({ uid }) => uid));
	const referenced = new Set<string>();
	if (remaining.size === 0) return referenced;

	const items: readItemConditionSubjectsFn.Definition[] = [
		draft,
	];
	for (const item of config.itemById.values()) {
		if (item.uid === draft.uid) continue;
		const groups = draft.groupMembershipChanges?.[item.uid];
		items.push(
			groups === undefined
				? item
				: {
						...item,
						groups: [
							...groups,
						],
					},
		);
	}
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
		if (!matches) return;
		remaining.delete(counterUid);
		referenced.add(counterUid);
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
	const readRulesFn = (
		conditions: readonly ConditionSchema.Type[],
		isSelfFn: (conditionUid: string) => boolean,
	) => {
		for (const { uid, root } of conditions)
			for (const { node: rule } of readConditionNodesFn(root))
				if (rule.type === "counter") markFn(rule, () => isSelfFn(uid));
	};
	for (const item of items) {
		readRulesFn(item.conditions, (conditionUid) =>
			readItemConditionSubjectsFn({
				item,
				items,
				conditionUid,
			}).some(({ uid }) => uid === draft.uid),
		);
		for (const { outcome } of readTimerOutcomeEntriesFn(item))
			readOutcomesFn(outcome, () => item.uid === draft.uid);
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
		readRulesFn(space.conditions, () => false);
		for (const { outcome } of readTimerOutcomeEntriesFn(space))
			readOutcomesFn(outcome, () => false);
		for (const { line } of readSpaceLineEntriesFn(space)) readLineFn(line, () => false);
		if (remaining.size === 0) break;
	}
	return referenced;
};
