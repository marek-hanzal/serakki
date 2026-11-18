import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperationParticipant } from "~/graph/type/GraphOperationParticipant";
import type { GraphIndexedOperation } from "~/graph/type/GraphIndexedOperation";

/** Snapshot adjacency shared by authored discovery, audits and operation paths. */
export interface GraphOperationIndex {
	readonly nodes: ReadonlyMap<string, GraphNode>;
	readonly participants: readonly GraphOperationParticipant[];
	readonly operations: readonly GraphIndexedOperation[];
	readonly outgoing: ReadonlyMap<string, readonly GraphIndexedOperation[]>;
}
