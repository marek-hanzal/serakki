export interface EditorSearchOption {
	readonly id: string;
	readonly label: string;
	readonly meta?: string;
	readonly terms: readonly string[];
	readonly identityTerms?: readonly string[];
	readonly descriptionTerms?: readonly string[];
	readonly keywordTerms?: readonly string[];
	readonly relatedTerms?: readonly string[];
}
