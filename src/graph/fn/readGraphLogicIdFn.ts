/** Local logic UIDs identify definitions only together with their owning Item. */
export const readGraphLogicIdFn = ({
	kind,
	ownerItemUid,
	uid,
}: {
	readonly kind: "ruleset" | "condition" | "influence";
	readonly ownerItemUid: string;
	readonly uid: string;
}): string =>
	`${kind}:${JSON.stringify([
		ownerItemUid,
		uid,
	])}`;
