import { Data } from "effect";

/** Buffered material reads require a real Item owner; world reads have no such requirement. */
export class InputContextError extends Data.TaggedError("InputContextError")<{
	readonly executionUid: string;
}> {}
