import type { GraphAuditFact } from "~studio/graph/type/GraphAuditFact";

export interface GraphAuditMatch {
	readonly nodeId: string;
	readonly reason: string;
	readonly facts: readonly GraphAuditFact[];
}
