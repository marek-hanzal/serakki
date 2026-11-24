/** Route search of the read-only Item View; the Edit form route extends it with its own deep-link selection. */
export interface ItemDetailSearch {
	readonly ruleSetUid?: number;
	readonly conditionUid?: number;
	readonly counterUid?: number;
	/**
	 * The section's Production Line, Interval or Interaction an Edit return names; the View reveals
	 * it once and drops the key. Section-scoped: each collection's UIDs are unique within its Item.
	 */
	readonly entryUid?: number;
}
