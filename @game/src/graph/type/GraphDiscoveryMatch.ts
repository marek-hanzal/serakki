import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphDiscoveryEdge } from "~/graph/type/GraphDiscoveryEdge";

/** Query-local evidence; repeated authored occurrences remain separate and are never summed. */
export interface GraphDiscoveryMatch {
	readonly operationId: string;
	readonly nodeId: string;
	readonly role: "owner" | "source" | "target" | "input" | "output" | "reference";
	readonly edgeKind?: GraphEdge["kind"];
	readonly metadata?: GraphDiscoveryEdge["metadata"];
}
