export interface StudioSearchOption<Value extends string | number = string | number> {
	readonly id: Value;
	readonly label: string;
	readonly meta?: string;
	readonly terms: readonly (string | number)[];
	readonly identityTerms?: readonly (string | number)[];
	readonly descriptionTerms?: readonly (string | number)[];
	readonly keywordTerms?: readonly (string | number)[];
	readonly relatedTerms?: readonly (string | number)[];
}
