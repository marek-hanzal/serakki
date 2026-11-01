import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A definition-local Condition requires complete definitions and its caller-supplied context. */
export class ConditionEvaluationError extends Data.TaggedError("ConditionEvaluationError")<{
	readonly definitionsUid: IdSchema.Type;
	readonly conditionUid: IdSchema.Type;
	readonly ruleSetUid?: IdSchema.Type;
	readonly ruleIndex?: number;
	readonly counterUid?: IdSchema.Type;
	readonly atmosphereUid?: IdSchema.Type;
	readonly spaceUid?: IdSchema.Type;
	readonly group?: string;
	readonly reason:
		| "missing-condition"
		| "empty-condition"
		| "missing-ruleset"
		| "empty-ruleset"
		| "missing-origin"
		| "invalid-origin"
		| "invalid-subject"
		| "missing-subject"
		| "missing-counter"
		| "missing-atmosphere"
		| "missing-space"
		| "missing-group";
}> {}
