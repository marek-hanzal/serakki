import { match } from "ts-pattern";
import { ListChecks, type LucideIcon } from "lucide-react";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { RuleTypeOptions } from "~studio/rule/constant/RuleTypeOptions";
import { readRuleQueryModeFn } from "~studio/rule/fn/readRuleQueryModeFn";

/** Label and icon of a Rule's kind; a range Rule reads its authored or derived count presentation. */
export const readRulePresentationFn = (
	rule: RuleSchema.Type,
	queryMode?: readRuleQueryModeFn.QueryMode,
): {
	readonly label: string;
	readonly icon: LucideIcon;
} => {
	const type = match(rule)
		.with(
			{
				type: "range",
			},
			() => queryMode ?? readRuleQueryModeFn(rule),
		)
		.otherwise(({ type }) => type);
	const presentation = RuleTypeOptions.find(({ value }) => value === type);
	return {
		label: presentation?.label ?? "Rule",
		icon: presentation?.icon ?? ListChecks,
	};
};
