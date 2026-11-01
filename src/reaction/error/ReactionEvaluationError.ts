import { Data } from "effect";

/** Invalid saved context is an invariant error, distinct from an unavailable Line attempt. */
export class ReactionEvaluationError extends Data.TaggedError("ReactionEvaluationError")<{
	readonly itemId?: string;
	readonly space?: string;
	readonly reactionUid: string;
	readonly reason: "missing-state" | "missing-line";
}> {}
