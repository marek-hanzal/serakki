import { Effect } from "effect";

import type { RuleSchema } from "~/production-line/schema/RuleSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { lineRuleFx } from "./lineRuleFx";

export namespace lineRulesFx {
	export interface Props {
		readonly origin: BoardLocationSchema.Type;
		readonly rules: readonly RuleSchema.Type[];
	}
}

/**
 * Evaluates an ordered collection of product-line rules without interpreting
 * their results into any consumer-specific line state.
 */
export const lineRulesFx = Effect.fn("lineRulesFx")(function* ({
	origin,
	rules,
}: lineRulesFx.Props) {
	return yield* Effect.forEach(rules, (rule) =>
		lineRuleFx({
			origin,
			rule,
		}),
	);
});
