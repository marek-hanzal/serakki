import { Effect } from "effect";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { resolveCounterTargetsFx } from "./resolveCounterTargetsFx";

/** Validate every selected state before existential comparison; no missing value becomes zero. */
export const evaluateCounterRuleFx = Effect.fn("evaluateCounterRuleFx")(function* ({
	rule,
	...context
}: {
	readonly rule: CounterRuleSchema.Type;
} & Omit<resolveCounterTargetsFx.Props, "target">) {
	const targets = yield* resolveCounterTargetsFx({
		...context,
		target: rule.target,
	});
	let active = false;
	for (const item of targets) {
		const state = item.counters?.[rule.counterUid];
		if (
			state === undefined ||
			!item.item.counters?.some((counter) => counter.uid === rule.counterUid)
		)
			return yield* new CounterEvaluationError({
				itemId: item.id,
				counterUid: rule.counterUid,
				reason: "missing-counter",
			});
		active ||=
			(rule.min === undefined ||
				(rule.minInclusive ? state.value >= rule.min : state.value > rule.min)) &&
			(rule.max === undefined ||
				(rule.maxInclusive ? state.value <= rule.max : state.value < rule.max));
	}
	return active;
});
