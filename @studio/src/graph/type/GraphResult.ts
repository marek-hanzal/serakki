import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";

export interface GraphResult {
	readonly projectId: string;
	readonly revision: number;
	readonly status: "yes" | "no" | "unknown";
	readonly truncated: boolean;
	readonly reasons: readonly ("depth" | "limit" | "expansions" | "timeout")[];
	readonly nodes: readonly GraphNode[];
	readonly edges: readonly GraphEdge[];
	readonly operations: readonly GraphOperation[];
	/** Each path stores node order and edge IDs; edge orientation remains authored in edges. */
	readonly paths: readonly {
		readonly nodes: readonly string[];
		readonly edges: readonly string[];
	}[];
	readonly expansions: number;
}
