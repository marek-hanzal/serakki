import type { GraphQueryError } from "~studio/graph/error/GraphQueryError";
import type { GraphAuditResult } from "~studio/graph/type/GraphAuditResult";
import type { GraphFlow } from "~studio/graph/type/GraphFlow";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphDiscoveryNode } from "~studio/graph/type/GraphDiscoveryNode";
import type { GraphDiscoveryEdge } from "~studio/graph/type/GraphDiscoveryEdge";
import type { GraphDiscoveryOperation } from "~studio/graph/type/GraphDiscoveryOperation";
import type { GraphDiscoveryMatch } from "~studio/graph/type/GraphDiscoveryMatch";
import type { GraphOperationAggregation } from "~studio/graph/type/GraphOperationAggregation";

export interface GraphBatchResult {
	readonly projectId: string;
	readonly revision: number;
	readonly snapshotId: string;
	readonly nodes: readonly GraphDiscoveryNode[];
	readonly edges: readonly GraphDiscoveryEdge[];
	readonly operations: readonly GraphDiscoveryOperation[];
	readonly queries: readonly {
		readonly id: string;
		readonly status: GraphResult["status"];
		readonly truncated: boolean;
		readonly reasons: GraphResult["reasons"];
		readonly expansions: number;
		readonly nodeIds: readonly string[];
		readonly edgeIds: readonly string[];
		readonly operationIds: readonly string[];
		readonly matches?: readonly GraphDiscoveryMatch[];
		readonly paths: GraphResult["paths"];
		readonly flows?: readonly GraphFlow[];
		readonly aggregation?: GraphOperationAggregation;
		readonly audit?: GraphAuditResult;
		readonly nextCursor?: string;
		readonly error?: Pick<GraphQueryError, "reason" | "message" | "missingNodeIds">;
	}[];
}
