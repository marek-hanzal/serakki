import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphDiscoveryNode } from "~/graph/type/GraphDiscoveryNode";

/** Projects the same explicit node scalar whitelist for every discovery entry point. */
export const readGraphDiscoveryNodeFn = (node: GraphNode): GraphDiscoveryNode => ({
	id: node.id,
	kind: node.kind,
	title: node.title,
	...(node.ownerSpaceUid === undefined
		? {}
		: {
				ownerSpaceUid: node.ownerSpaceUid,
				localUid: node.localUid,
			}),
	...(node.ownerItemUid === undefined
		? {}
		: {
				ownerItemUid: node.ownerItemUid,
				localUid: node.localUid,
			}),
	...(node.spaceUid === undefined
		? {}
		: {
				spaceUid: node.spaceUid,
			}),
	...(node.lifetimeSeconds === undefined
		? {}
		: {
				lifetimeSeconds: node.lifetimeSeconds,
			}),
	...(node.intervalSeconds === undefined
		? {}
		: {
				intervalSeconds: node.intervalSeconds,
			}),
	...(node.missing
		? {
				missing: true,
			}
		: {}),
});
