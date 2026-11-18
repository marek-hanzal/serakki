import { Data } from "effect";

export class GraphQueryError extends Data.TaggedError("GraphQueryError")<{
	readonly reason:
		| "invalid-query"
		| "stale-revision"
		| "stale-snapshot"
		| "expired-cursor"
		| "missing-node";
	readonly message: string;
	readonly missingNodeIds?: readonly string[];
}> {}
