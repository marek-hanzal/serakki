import type { GraphOperation } from "~studio/graph/type/GraphOperation";

export interface GraphOperationReadResult {
	readonly projectId: string;
	readonly revision: number;
	readonly snapshotId: string;
	readonly operations: readonly GraphOperation[];
	readonly issues: readonly {
		readonly operationId: string;
		readonly reason: "missing-operation";
	}[];
}
