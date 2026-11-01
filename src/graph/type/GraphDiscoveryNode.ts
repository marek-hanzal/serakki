import type { GraphNode } from "~/graph/type/GraphNode";

export interface GraphDiscoveryNode {
	readonly id: string;
	readonly kind: GraphNode["kind"];
	readonly title: string;
	readonly ownerItemUid?: string;
	readonly ownerSpaceUid?: string;
	readonly localUid?: string;
	readonly missing?: boolean;
	readonly lifetimeSeconds?: number;
	readonly intervalSeconds?: number;
	readonly spaceUid?: string;
}
