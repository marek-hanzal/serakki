import { Data } from "effect";

/** Renderer host readiness or invalidation failed before any repository request. */
export class EditorProjectHostError extends Data.TaggedError("EditorProjectHostError")<{
	readonly operation: "read-service-status" | "subscribe-project-changes";
	readonly message: string;
	readonly cause: unknown;
}> {}
