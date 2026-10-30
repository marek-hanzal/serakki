import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { resolveActionRuleFx } from "~/production-action/fx/resolveActionRuleFx";
import { RuleTypeSchema } from "~/production-line/schema/RuleTypeSchema";
import type { RuleSchema } from "~/production-line/schema/RuleSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { evaluateConditionsFx } from "~/production-condition/fx/evaluateConditionsFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

interface ConditionalRuleResult {
	readonly active: boolean;
}

export namespace lineRuleFx {
	export interface Props {
		origin: BoardLocationSchema.Type;
		rule: RuleSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
	}

	export type Result =
		| resolveActionRuleFx.Result
		| (ConditionalRuleResult & {
				readonly type: "show" | "hide";
		  })
		| (ConditionalRuleResult & {
				readonly adjustMs: number;
				readonly type: "runtime:adjust";
		  })
		| (ConditionalRuleResult & {
				readonly multiplier: number;
				readonly type: "runtime:multiplier";
		  });
}

/** Evaluates conditions once, retaining the concrete rule payload for its consumer. */
export const lineRuleFx = Effect.fn("lineRuleFx")(function* ({
	origin,
	rule,
	subjectItemId,
}: lineRuleFx.Props) {
	const active = yield* evaluateConditionsFx({
		origin,
		conditions: rule.when,
		subjectItemId,
	});
	return match(rule)
		.returnType<lineRuleFx.Result>()
		.with(
			{
				type: P.union(
					RuleTypeSchema.enum.Enable,
					RuleTypeSchema.enum.Disable,
					RuleTypeSchema.enum.Show,
					RuleTypeSchema.enum.Hide,
				),
			},
			({ type }) => ({
				active,
				type,
			}),
		)
		.with(
			{
				type: RuleTypeSchema.enum.RuntimeAdjust,
			},
			({ type, adjustMs }) => ({
				active,
				type,
				adjustMs,
			}),
		)
		.with(
			{
				type: RuleTypeSchema.enum.RuntimeMultiplier,
			},
			({ type, multiplier }) => ({
				active,
				type,
				multiplier,
			}),
		)
		.exhaustive();
});
