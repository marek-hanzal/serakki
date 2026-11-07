/** Local logic UIDs require their exact authored Item namespace. */
export const readGraphLogicIdFn = ({
	kind,
	ownerItemUid,
	uid,
}: {
	readonly kind: "ruleset" | "condition" | "counter";
	readonly ownerItemUid: string;
	readonly uid: string;
}): string =>
	`${kind}:${JSON.stringify([
		ownerItemUid,
		uid,
	])}`;
