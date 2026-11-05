import type { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";

/** A missing Condition has no blocker or fabricated Rule identity. */
export const readLineRuleBlockersFn = ({
	line,
	gate,
}: {
	readonly line: Pick<LineSchema.Type, "available">;
	readonly gate: evaluateConditionGateFx.Result;
}): LineRuleBlockerSchema.Type[] => {
	if (line.available === undefined || gate.active) return [];
	return [
		{
			type: "availability-unmet",
			conditionUid: line.available,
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
