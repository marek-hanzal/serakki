import type { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProductionLineRuleBlockerSchema } from "~/production/schema/ProductionLineRuleBlockerSchema";

/** A missing Condition has no blocker or fabricated Rule identity. */
export const readProductionLineRuleBlockersFn = ({
	conditionUid,
	gate,
}: {
	readonly conditionUid?: IdSchema.Type;
	readonly gate: evaluateConditionGateFx.Result;
}): ProductionLineRuleBlockerSchema.Type[] => {
	if (conditionUid === undefined || gate.active) return [];
	return [
		{
			type: "availability-unmet",
			conditionUid,
			ruleSetUid: gate.ruleSetUid,
			ruleIndex: gate.ruleIndex,
			...(gate.hint === undefined
				? {}
				: {
						hint: gate.hint,
					}),
		},
	];
};
