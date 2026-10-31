import type { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";

/** Veto is the primary blocker; both failed sides retain their selected fact identity. */
export const readLineRuleBlockersFn = ({
	line,
	gate,
}: {
	readonly line: Pick<LineSchema.Type, "enable" | "disable">;
	readonly gate: evaluateConditionGateFx.Result;
}): LineRuleBlockerSchema.Type[] => {
	const blockers: LineRuleBlockerSchema.Type[] = [];
	if (gate.veto.active)
		blockers.push({
			type: "disable-rule-active",
			conditionUid: line.disable,
			ruleSetUid: gate.veto.ruleSetUid,
			ruleIndex: gate.veto.ruleIndex,
			hint: gate.veto.hint,
		});
	if (!gate.allow.active)
		blockers.push({
			type: "enable-rule-unmet",
			conditionUid: line.enable,
			ruleSetUid: gate.allow.ruleSetUid,
			ruleIndex: gate.allow.ruleIndex,
			hint: gate.allow.hint,
		});
	return blockers;
};
