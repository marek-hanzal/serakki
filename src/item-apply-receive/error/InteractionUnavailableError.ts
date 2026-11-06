import { Data } from "effect";
export class InteractionUnavailableError extends Data.TaggedError("InteractionUnavailableError")<{
	readonly interactionUid: string;
	readonly reason: "availability-unmet" | "no-ready-line" | "subject-changed";
	readonly branch?: "dragged" | "target";
	readonly conditionUid?: string;
	readonly ruleSetUid?: string;
	readonly ruleIndex?: number;
	readonly hint?: string;
}> {}
