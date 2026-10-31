export interface GraphNode {
	readonly id: string;
	readonly kind:
		| "item"
		| "space"
		| "destination"
		| "start"
		| "playlist"
		| "atmosphere"
		| "ruleset"
		| "condition"
		| "influence"
		| "counter";
	readonly title: string;
	/** Item-local logic identity; absent on non-logic nodes. */
	readonly ownerItemUid?: string;
	readonly localUid?: string;
	readonly missing: boolean;
	readonly source: readonly (string | number)[];
	/** Initialization recipe for an owner-specific Inventory destination, not a runtime room. */
	readonly spaceUid?: string;
	/** Authored item scheduling, converted without rounding or evaluating rules. */
	readonly lifetimeSeconds?: number;
	readonly intervalSeconds?: number;
}
