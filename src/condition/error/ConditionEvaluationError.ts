import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A definition-local Condition requires complete definitions and its caller-supplied context. */
export class ConditionEvaluationError extends Data.TaggedError("ConditionEvaluationError")<{
	readonly definitionsUid: IdSchema.Type;
	readonly conditionUid: IdSchema.Type;
	readonly ruleSetUid?: IdSchema.Type;
	readonly ruleIndex?: number;
	readonly counterUid?: IdSchema.Type;
	readonly spaceUid?: IdSchema.Type;
	readonly atmosphereUid?: IdSchema.Type;
	readonly phaseUid?: IdSchema.Type;
	readonly groupUid?: IdSchema.Type;
	readonly reason:
		| "missing-condition"
		| "empty-condition"
		| "empty-ruleset"
		| "missing-origin"
		| "invalid-origin"
		| "invalid-subject"
		| "missing-subject"
		| "missing-counter"
		| "missing-space"
		| "missing-atmosphere"
		| "missing-atmosphere-phase"
		| "missing-group";
}> {}
