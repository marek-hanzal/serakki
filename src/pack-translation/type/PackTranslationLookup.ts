/** Read-only locale projection built once from the admitted canonical config. */
export interface PackTranslationLookup {
	readonly translateGameFn: (field: "title" | "introduction", source: string) => string;
	readonly translateItemFn: (
		itemUid: string,
		field: "title" | "description",
		source: string,
	) => string;
	readonly translateLineFn: (
		lineUid: string,
		field: "title" | "description",
		source: string,
	) => string;
	readonly translateHintFn: (
		ownerItemUid: string,
		conditionUid: string,
		source: string,
	) => string;
	readonly translateCounterFn: (
		ownerItemUid: string,
		counterUid: string,
		source: string,
	) => string;
}
