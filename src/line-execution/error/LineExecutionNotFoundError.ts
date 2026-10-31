import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export class LineExecutionNotFoundError extends Data.TaggedError("LineExecutionNotFoundError")<{
	readonly itemId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
}> {}
