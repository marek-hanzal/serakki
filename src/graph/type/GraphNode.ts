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
		| "influence"
		| "counter"
		| "move";
	readonly title: string;
	/** Local logic identity qualified by its authored Item or Space; absent on non-logic nodes. */
	readonly ownerItemUid?: string;
	readonly ownerSpaceUid?: string;
	readonly localUid?: string;
	readonly missing: boolean;
	readonly source: readonly (string | number)[];
	/** Initialization recipe for an owner-specific Inventory destination, not a runtime room. */
	readonly spaceUid?: string;
	/** Authored Item or Space scheduling, converted without rounding or evaluating rules. */
	readonly lifetimeSeconds?: number;
	readonly intervalSeconds?: number;
}
