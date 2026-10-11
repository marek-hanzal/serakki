import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { lineRuleFx } from "~/production-line/fx/lineRuleFx";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";
import { resolveLineEnableFn } from "~/production-line/fn/resolveLineEnableFn";

/** Explains canonical enablement from the same ordered rule evaluation, without requiring hints. */
export const readLineRuleBlockersFn = ({
	line,
	rules,
}: {
	readonly line: Pick<LineSchema.Type, "enable" | "rules">;
	readonly rules: readonly lineRuleFx.Result[];
}): LineRuleBlockerSchema.Type[] => {
	if (
		resolveLineEnableFn({
			line,
			rules,
		})
	)
		return [];
	const blockers: LineRuleBlockerSchema.Type[] = [];
	if (!line.enable && !line.rules.some((rule) => rule.type === "enable"))
		blockers.push({
			type: "disabled",
		});
	for (const [ruleIndex, rule] of line.rules.entries()) {
		const evaluated = rules[ruleIndex];
		if (evaluated === undefined) continue;
		if (
			(rule.type === "enable" && !evaluated.active) ||
			(rule.type === "disable" && evaluated.active)
		)
			blockers.push({
				type: rule.type === "enable" ? "enable-rule-unmet" : "disable-rule-active",
				ruleIndex,
				...(rule.hint?.trim()
					? {
							hint: rule.hint.trim(),
						}
					: {}),
			});
	}
	return blockers;
};
