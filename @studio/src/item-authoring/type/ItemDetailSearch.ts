/** Route search of the read-only Item View; the Edit form route extends it with its own deep-link selection. */
export interface ItemDetailSearch {
	readonly ruleSetUid?: number;
	readonly conditionUid?: number;
	readonly counterUid?: number;
}
