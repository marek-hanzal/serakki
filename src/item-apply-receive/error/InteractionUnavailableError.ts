import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ConditionResult } from "~/condition/type/ConditionResult";

export namespace InteractionUnavailableError {
	export type Branch = "dragged" | "target";
	export type Detail =
		| {
				readonly reason: "availability-unmet";
				readonly condition: ConditionResult;
		  }
		| {
				readonly reason: "subject-changed";
				readonly itemId: IdSchema.Type;
		  };
}

/** The selected interaction retains the exact branch and rejection-time evidence. */
export class InteractionUnavailableError extends Data.TaggedError("InteractionUnavailableError")<{
	readonly interactionUid: IdSchema.Type;
	readonly branch: InteractionUnavailableError.Branch;
	readonly detail: InteractionUnavailableError.Detail;
}> {}
