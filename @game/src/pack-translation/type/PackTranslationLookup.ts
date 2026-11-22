/** Read-only locale projection built once from the admitted canonical config. */
export interface PackTranslationLookup {
	readonly translateGameFn: (field: "title" | "introduction", source: string) => string;
	readonly translateItemFn: (
		itemUid: number,
		field: "title" | "description",
		source: string,
	) => string;
	readonly translateLineFn: (
		lineUid: number,
		field: "title" | "description",
		source: string,
	) => string;
	readonly translateSpaceFn: (
		spaceUid: number,
		field: "title" | "description",
		source: string,
	) => string;
	readonly translateHintFn: (
		ownerItemUid: number,
		conditionUid: number,
		source: string,
	) => string;
	readonly translateCounterFn: (counterUid: number, source: string) => string;
}
