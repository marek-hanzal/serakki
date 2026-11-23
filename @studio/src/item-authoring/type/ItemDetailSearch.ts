/** Nested selection an Item View section and its Edit form share in their route search. */
export interface ItemDetailSearch {
	readonly ruleSetUid?: number;
	readonly conditionUid?: number;
	readonly counterUid?: number;
	readonly intervalUid?: number;
	readonly productionUid?: number;
	readonly interaction?: number;
}
