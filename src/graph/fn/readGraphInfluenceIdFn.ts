import type { GraphNode } from "~/graph/type/GraphNode";

/** A change belongs to one exact consumer; equal local UIDs in sibling consumers are independent. */
export const readGraphInfluenceIdFn = ({
	ownerItemUid,
	consumer,
	uid,
}: {
	readonly ownerItemUid: string;
	readonly consumer: NonNullable<GraphNode["influenceConsumer"]>;
	readonly uid: string;
}): string =>
	`influence:${JSON.stringify([
		ownerItemUid,
		consumer.type,
		consumer.uid,
		uid,
	])}`;
