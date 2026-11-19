import type { GraphAuditMatch } from "~studio/graph/type/GraphAuditMatch";

export interface GraphAuditResult {
	readonly matches: readonly GraphAuditMatch[];
	/** Number of confirmed matches; only a complete analysis makes this a total. */
	readonly count: number;
	readonly complete: boolean;
}
