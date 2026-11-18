import type { GraphAuditItem } from "~/graph/type/GraphAuditItem";

export interface GraphAuditIndex {
	readonly items: readonly GraphAuditItem[];
}
