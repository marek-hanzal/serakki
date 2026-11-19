import { Data } from "effect";

/** One Studio project operation could not safely validate or address its requested value. */
export class ProjectOperationError extends Data.TaggedError("StudioProjectError")<{
	readonly reason:
		| "invalid-artwork"
		| "invalid-image"
		| "invalid-config"
		| "invalid-item"
		| "invalid-resource-title"
		| "project-not-found";
	readonly message: string;
	readonly cause?: unknown;
}> {}
