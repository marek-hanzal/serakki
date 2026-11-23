/** Creation intent and seed values that every route of a new Item's first form visit retains. */
export interface ItemFormSeed {
	readonly defaultTitle?: string;
	readonly create?: boolean;
	readonly resourceUid?: number;
}
