import { Data } from "effect";

/** Renderer host failed to register project invalidations. */
export class StudioProjectHostError extends Data.TaggedError("StudioProjectHostError")<{
	readonly operation: "subscribe-project-changes";
	readonly message: string;
	readonly cause: unknown;
}> {}
