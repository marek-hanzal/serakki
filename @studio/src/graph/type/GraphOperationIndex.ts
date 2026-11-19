import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphOperationParticipant } from "~studio/graph/type/GraphOperationParticipant";
import type { GraphIndexedOperation } from "~studio/graph/type/GraphIndexedOperation";

/** Snapshot adjacency shared by authored discovery, audits and operation paths. */
export interface GraphOperationIndex {
	readonly nodes: ReadonlyMap<string, GraphNode>;
	readonly participants: readonly GraphOperationParticipant[];
	readonly operations: readonly GraphIndexedOperation[];
	readonly outgoing: ReadonlyMap<string, readonly GraphIndexedOperation[]>;
}
