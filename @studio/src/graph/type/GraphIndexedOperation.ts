import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import type { GraphOperationSource } from "~studio/graph/type/GraphOperationSource";

export interface GraphIndexedOperation {
	readonly operation: GraphOperation;
	readonly sources: readonly GraphOperationSource[];
	readonly outputs: readonly GraphEdge[];
}
