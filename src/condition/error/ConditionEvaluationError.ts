import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A reusable Condition cannot be evaluated with a missing definition or required context. */
export class ConditionEvaluationError extends Data.TaggedError("ConditionEvaluationError")<{
	readonly conditionUid: IdSchema.Type;
	readonly ruleSetUid?: IdSchema.Type;
	readonly ruleIndex?: number;
	readonly reason:
		| "missing-condition"
		| "empty-condition"
		| "missing-ruleset"
		| "empty-ruleset"
		| "missing-origin"
		| "invalid-origin"
		| "missing-subject";
}> {}
