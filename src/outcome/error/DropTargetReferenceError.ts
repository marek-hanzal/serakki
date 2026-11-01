import { Data } from "effect";

/** Authored references are configuration failures, independently of live target availability. */
export class DropTargetReferenceError extends Data.TaggedError("DropTargetReferenceError")<{
	readonly reason: "missing-item" | "missing-group" | "missing-space";
	readonly reference: string;
}> {}
