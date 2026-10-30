import { Effect } from "effect";

import type { RuleSchema } from "~/production-action/schema/RuleSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { evaluateConditionsFx } from "~/production-condition/fx/evaluateConditionsFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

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
	subjectItemId,
}: {
	readonly origin: BoardLocationSchema.Type;
	readonly rule: RuleSchema.Type;
	readonly subjectItemId?: IdSchema.Type;
}) {
	const active = yield* evaluateConditionsFx({
		origin,
		conditions: rule.when,
		subjectItemId,
	});
	return {
		active,
		type: rule.type,
	} satisfies resolveActionRuleFx.Result;
});
