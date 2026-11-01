export interface WikiDocument {
	readonly slug: string;
	readonly title: string;
	readonly sections: readonly {
		readonly id: string;
		readonly title: string;
		readonly depth: number;
		readonly path: readonly string[];
		readonly text: string;
		readonly startLine: number;
		readonly endLine: number;
	}[];
}
