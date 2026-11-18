import navigation from "../../../../wiki/navigation.json";
import type { WikiDocument } from "../type/WikiDocument";

const sources = import.meta.glob<WikiDocument>(
	[
		"../../../../wiki/**/*.md",
		"!../../../../wiki/_internal/**",
	],
	{
		query: "?wiki-index",
		import: "default",
		eager: true,
	},
);

export const wikiCatalog = {
	navigation,
	documents: Object.values(sources),
};
