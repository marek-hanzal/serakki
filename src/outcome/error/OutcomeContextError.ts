import { Data } from "effect";

/** A Line use must supply every context identity required by its authored Outcomes. */
export class OutcomeContextError extends Data.TaggedError("OutcomeContextError")<{
	readonly reason: "missing-self" | "missing-interaction-target" | "missing-line-selection";
}> {}
