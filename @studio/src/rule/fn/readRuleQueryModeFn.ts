import type { RuleSchema } from "~/rule/schema/RuleSchema";

export namespace readRuleQueryModeFn {
	export type QueryMode = "exists" | "count" | "range";
}

/** Creation aliases are editor presentation; all stored predicates use canonical count bounds. */
export const readRuleQueryModeFn = (
	rule: RuleSchema.Type,
): readRuleQueryModeFn.QueryMode | undefined => {
	if (rule.type !== "range") return undefined;
	if (rule.min === 1 && rule.max === undefined) return "exists";
	if (rule.min !== undefined && rule.min === rule.max) return "count";
	return "range";
};
