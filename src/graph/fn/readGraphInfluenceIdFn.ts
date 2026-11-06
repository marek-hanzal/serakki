import type { GraphNode } from "~/graph/type/GraphNode";

/** A change belongs to one exact value; equal local UIDs on sibling values are independent. */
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
		consumer.type === "counter" ? consumer.bound : "runtimeMs",
		uid,
	])}`;
