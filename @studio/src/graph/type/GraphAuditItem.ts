import type { GraphAuditFact } from "~studio/graph/type/GraphAuditFact";

export interface GraphAuditItem {
	readonly nodeId: string;
	readonly connected: boolean;
	readonly referenceOnly: boolean;
	readonly facts: readonly GraphAuditFact[];
}
