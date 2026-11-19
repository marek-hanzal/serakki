import type { GraphNode } from "~studio/graph/type/GraphNode";

export interface GraphDiscoveryNode {
	readonly id: string;
	readonly kind: GraphNode["kind"];
	readonly title: string;
	readonly missing?: boolean;
	readonly spaceUid?: number;
}
