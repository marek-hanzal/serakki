import { match } from "ts-pattern";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";

const readConstantRuleSetFn = (ruleSet: RuleSetSchema.Type): boolean | undefined => {
	if (ruleSet.rules.length === 0) return undefined;
	let constant = true;
	for (const rule of ruleSet.rules) {
		const value = match(rule)
			.with(
				{
					type: "constant",
				},
				({ value, not }) => value !== not,
			)
			.otherwise(() => undefined);
		if (value === false) return false;
		if (value === undefined) constant = false;
	}
	return constant ? true : undefined;
};

/** Static boolean classification for authored guarantees; undefined depends on live facts. */
export const readConstantConditionFn = (condition: ConditionSchema.Type): boolean | undefined => {
	if (condition.ruleSets.length === 0) return undefined;
	let constant = true;
	for (const ruleSet of condition.ruleSets) {
		const value = readConstantRuleSetFn(ruleSet);
		if (value === undefined) constant = false;
		else if (value !== ruleSet.not) return true;
	}
	return constant ? false : undefined;
};
