import { Data } from "effect";

/** Invalid saved context is an invariant error, distinct from an unavailable Outcome attempt. */
export class ReactionEvaluationError extends Data.TaggedError("ReactionEvaluationError")<{
	readonly itemId: string;
	readonly reactionUid: string;
	readonly reason: "missing-state";
}> {}
