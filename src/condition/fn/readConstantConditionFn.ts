import { match } from "ts-pattern";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";

const readConstantRuleSetFn = (ruleSet: RuleSetSchema.Type | undefined): boolean | undefined => {
	if (ruleSet === undefined || ruleSet.rules.length === 0) return undefined;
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
export const readConstantConditionFn = (
	condition: ConditionSchema.Type,
	ruleSets: ReadonlyArray<RuleSetSchema.Type>,
): boolean | undefined => {
	if (condition.ruleSets.length === 0) return undefined;
	let constant = true;
	for (const reference of condition.ruleSets) {
		const value = readConstantRuleSetFn(
			ruleSets.find(({ uid }) => uid === reference.ruleSetUid),
		);
		if (value === undefined) constant = false;
		else if (value !== reference.not) return true;
	}
	return constant ? false : undefined;
};
