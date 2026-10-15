import { Data } from "effect";

export class ProjectResourceStorageError extends Data.TaggedError("ProjectResourceStorageError")<{
	readonly operation: "publish" | "resolve";
	readonly cause: unknown;
}> {}
