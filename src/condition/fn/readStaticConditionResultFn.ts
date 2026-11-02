import { isMatching } from "ts-pattern";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { ConditionResult } from "~/condition/type/ConditionResult";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Only a wholly constant closure can avoid runtime admission and evaluation.
 * Inspect every alternative even after a boolean answer: later invalid or dynamic
 * rules must still use the evaluator's ordered preflight and failure provenance.
 */
export const readStaticConditionResultFn = ({
	definitions,
	conditionUid,
}: {
	readonly definitions: ConditionDefinitions;
	readonly conditionUid: IdSchema.Type;
}): ConditionResult | undefined => {
	const condition = definitions.conditions.find(({ uid }) => uid === conditionUid);
	if (condition === undefined) return undefined;
	let first: ConditionResult | undefined;
	let accepted: ConditionResult | undefined;
	for (const reference of condition.ruleSets) {
		const ruleSet = definitions.ruleSets.find(({ uid }) => uid === reference.ruleSetUid);
		if (ruleSet === undefined) return undefined;
		let selected: ConditionResult | undefined;
		for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
			if (
				!isMatching(
					{
						type: "constant",
					},
					rule,
				)
			)
				return undefined;
			const active = rule.not ? !rule.value : rule.value;
			if (selected === undefined || (selected.active && !active)) {
				const hintField = rule.value ? "hintTrue" : "hintFalse";
				const hint = rule[hintField];
				selected = {
					active,
					ruleSetUid: ruleSet.uid,
					ruleIndex,
					hintField,
					...(hint === undefined
						? {}
						: {
								hint,
							}),
				};
			}
		}
		if (selected === undefined) return undefined;
		const result = {
			...selected,
			active: reference.not ? !selected.active : selected.active,
		};
		first ??= result;
		if (result.active) accepted ??= result;
	}
	return accepted ?? first;
};
