import { Effect } from "effect";
import { match } from "ts-pattern";

import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { evaluateConditionsFx } from "~/production-condition/fx/evaluateConditionsFx";
import type { OutcomeRuleSchema } from "~/outcome/schema/OutcomeRuleSchema";
import { OutcomeRuleTypeSchema } from "~/outcome/schema/OutcomeRuleTypeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace resolveOutcomeRulesEnabledFx {
	export interface Props {
		readonly origin: BoardLocationSchema.Type;
		readonly rules: ReadonlyArray<OutcomeRuleSchema.Type>;
		readonly subjectItemId?: IdSchema.Type;
	}
}

/** Resolves one ordered availability-rule collection with Disable veto semantics. */
export const resolveOutcomeRulesEnabledFx = Effect.fn("resolveOutcomeRulesEnabledFx")(function* ({
	origin,
	rules,
	subjectItemId,
}: resolveOutcomeRulesEnabledFx.Props) {
	for (const rule of rules) {
		const active = yield* evaluateConditionsFx({
			origin,
			conditions: rule.when,
			subjectItemId,
		});
		const enabled = match(rule.type)
			.with(OutcomeRuleTypeSchema.enum.Enable, () => active)
			.with(OutcomeRuleTypeSchema.enum.Disable, () => !active)
			.exhaustive();
		if (!enabled) return false;
	}
	return true;
});
