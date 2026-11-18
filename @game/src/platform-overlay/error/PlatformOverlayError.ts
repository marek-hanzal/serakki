import { Data } from "effect";

export class PlatformOverlayError extends Data.TaggedError("PlatformOverlayError")<{
	readonly message: string;
	readonly cause?: unknown;
}> {}
