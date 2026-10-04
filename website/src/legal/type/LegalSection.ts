export interface LegalSection {
	readonly id: string;
	readonly title: string;
	readonly paragraphs: readonly string[];
	readonly items?: readonly string[];
	readonly links?: readonly {
		readonly label: string;
		readonly href: string;
	}[];
}
