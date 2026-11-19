import type { GraphAuditItem } from "~studio/graph/type/GraphAuditItem";

export interface GraphAuditIndex {
	readonly items: readonly GraphAuditItem[];
}
