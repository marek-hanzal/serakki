import type { Effect } from "effect";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphQueryError } from "~/graph/error/GraphQueryError";
import type {
	GraphDiscoveryResult,
	GraphBatchResult,
	GraphOperationReadResult,
} from "~/graph/type/GraphDiscoveryResult";

/** Read capability bound to one detached publication, including in-flight reads after replacement. */
export interface ProjectGraphSnapshot
	extends Pick<GraphDiscoveryResult, "projectId" | "revision" | "snapshotId"> {
	readonly queryFx: (input: unknown) => Effect.Effect<GraphResult, GraphQueryError>;
	readonly discoveryFx: (input: unknown) => Effect.Effect<GraphDiscoveryResult, GraphQueryError>;
	readonly batchFx: (input: unknown) => Effect.Effect<GraphBatchResult, GraphQueryError>;
	readonly readOperationsFx: (
		input: unknown,
	) => Effect.Effect<GraphOperationReadResult, GraphQueryError>;
}
