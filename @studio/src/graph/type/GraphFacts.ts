import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";

export interface GraphFacts {
	readonly nodes: readonly GraphNode[];
	readonly operations: readonly GraphOperation[];
	readonly edges: readonly GraphEdge[];
}
