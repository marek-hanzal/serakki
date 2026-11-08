export interface GraphNode {
	readonly id: string;
	readonly kind:
		| "item"
		| "space"
		| "destination"
		| "start"
		| "playlist"
		| "atmosphere"
		| "material"
		| "ruleset"
		| "condition"
		| "counter";
	readonly title: string;
	/** Local Condition/group identity qualified by its authored Item; absent on catalogue nodes. */
	readonly ownerItemUid?: string;
	readonly localUid?: string;
	readonly missing: boolean;
	readonly source: readonly (string | number)[];
	/** Initialization recipe for an owner-specific Inventory destination, not a runtime room. */
	readonly spaceUid?: string;
}
