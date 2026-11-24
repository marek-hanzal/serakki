/**
 * Route search of the read-only Item View. The Edit form route shares the Rule, Condition and
 * Counter selection. `entryUid` names the Production Line, Interval or Interaction open in Edit;
 * Save, Discard and the form Back target write it and the View reveals it once on arrival. A Back
 * through native history returns to the earlier View entry as it was, with its scroll restored.
 * The section scopes the key: each collection's UIDs are unique within its Item.
 */
export interface ItemDetailSearch {
	readonly ruleSetUid?: number;
	readonly conditionUid?: number;
	readonly counterUid?: number;
	readonly entryUid?: number;
}
