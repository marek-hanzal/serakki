import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphDiscoveryNode } from "~studio/graph/type/GraphDiscoveryNode";

/** Projects the same explicit node scalar whitelist for every discovery entry point. */
export const readGraphDiscoveryNodeFn = (node: GraphNode): GraphDiscoveryNode => ({
	id: node.id,
	kind: node.kind,
	title: node.title,
	...(node.spaceUid === undefined
		? {}
		: {
				spaceUid: node.spaceUid,
			}),
	...(node.missing
		? {
				missing: true,
			}
		: {}),
});
