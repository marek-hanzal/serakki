export interface LegalDocumentContent {
	readonly title: string;
	readonly version: string;
	readonly description: string;
	readonly downloadNotice?: string;
	readonly preamble: string;
	readonly sections: readonly {
		readonly id: string;
		readonly title: string;
		readonly markdown: string;
	}[];
}
