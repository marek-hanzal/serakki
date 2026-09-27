import { Effect } from "effect";

import type { RuleSchema } from "~/production-action/schema/RuleSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { evaluateConditionsFx } from "~/production-condition/fx/evaluateConditionsFx";

export namespace resolveActionRuleFx {
	export type Result =
		| {
				readonly active: boolean;
				readonly type: "enable";
		  }
		| {
				readonly active: boolean;
				readonly type: "disable";
		  };
}

/** Evaluates one immediate-action availability rule from a real visible origin. */
export const resolveActionRuleFx = Effect.fn("resolveActionRuleFx")(function* ({
	origin,
	rule,
}: {
	readonly origin: BoardLocationSchema.Type;
	readonly rule: RuleSchema.Type;
}) {
	const active = yield* evaluateConditionsFx({
		origin,
		conditions: rule.when,
	});
	return {
		active,
		type: rule.type,
	} satisfies resolveActionRuleFx.Result;
});
