import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphOperationSource } from "~/graph/type/GraphOperationSource";

export interface GraphIndexedOperation {
	readonly operation: GraphOperation;
	readonly sources: readonly GraphOperationSource[];
	readonly outputs: readonly GraphEdge[];
}
