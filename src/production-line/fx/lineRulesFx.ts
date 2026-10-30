import { Effect } from "effect";

import type { RuleSchema } from "~/production-line/schema/RuleSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { lineRuleFx } from "./lineRuleFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace lineRulesFx {
	export interface Props {
		readonly origin: BoardLocationSchema.Type;
		readonly rules: readonly RuleSchema.Type[];
		readonly subjectItemId?: IdSchema.Type;
	}
}

/**
 * Evaluates an ordered collection of product-line rules without interpreting
 * their results into any consumer-specific line state.
 */
export const lineRulesFx = Effect.fn("lineRulesFx")(function* ({
	origin,
	rules,
	subjectItemId,
}: lineRulesFx.Props) {
	return yield* Effect.forEach(rules, (rule) =>
		lineRuleFx({
			origin,
			rule,
			subjectItemId,
		}),
	);
});
