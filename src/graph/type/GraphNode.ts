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
		| "influence";
	readonly title: string;
	readonly missing: boolean;
	readonly source: readonly (string | number)[];
	/** Initialization recipe for an owner-specific Inventory destination, not a runtime room. */
	readonly spaceUid?: string;
	/** Authored item scheduling, converted without rounding or evaluating rules. */
	readonly lifetimeSeconds?: number;
	readonly intervalSeconds?: number;
}
