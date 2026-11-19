import type { Effect } from "effect";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphQueryError } from "~studio/graph/error/GraphQueryError";
import type { GraphDiscoveryResult } from "~studio/graph/type/GraphDiscoveryResult";
import type { GraphBatchResult } from "~studio/graph/type/GraphBatchResult";
import type { GraphOperationReadResult } from "~studio/graph/type/GraphOperationReadResult";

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
