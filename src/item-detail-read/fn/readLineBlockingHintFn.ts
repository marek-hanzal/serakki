import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readLineBlockingHintFn {
	export interface Result {
		readonly hint: string;
		readonly ruleSetUid: IdSchema.Type;
	}
}

/** Hidden Lines have no hint; the selected veto or unmet permission keeps its RuleSet identity. */
export const readLineBlockingHintFn = ({
	gate,
	visible,
}: {
	readonly gate: evaluateConditionGateFx.Result;
	readonly visible: boolean;
}): readLineBlockingHintFn.Result | undefined => {
	if (!visible || gate.active) return undefined;
	const selected = gate.veto.active ? gate.veto : gate.allow;
	return selected.hint === undefined
		? undefined
		: {
				hint: selected.hint,
				ruleSetUid: selected.ruleSetUid,
			};
};
