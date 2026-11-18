import { Data } from "effect";

export class AudioProcessingError extends Data.TaggedError("AudioProcessingError")<{
	readonly message: string;
	readonly cause?: unknown;
}> {}
