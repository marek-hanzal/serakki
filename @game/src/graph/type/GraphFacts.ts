import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphEdge } from "~/graph/type/GraphEdge";

export interface GraphFacts {
	readonly nodes: readonly GraphNode[];
	readonly operations: readonly GraphOperation[];
	readonly edges: readonly GraphEdge[];
}
