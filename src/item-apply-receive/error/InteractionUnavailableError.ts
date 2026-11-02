import { Data } from "effect";
export class InteractionUnavailableError extends Data.TaggedError("InteractionUnavailableError")<{
	readonly interactionUid: string;
	readonly branch: "dragged" | "target";
	readonly reason: "no-ready-line" | "subject-changed";
}> {}
