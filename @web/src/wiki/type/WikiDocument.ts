import type { TocItem } from "rehype-mdx-toc";

export interface WikiDocument {
	readonly slug: string;
	readonly title: string;
	/** Search snippet authored in `wiki/navigation.json`, or the title for a page outside the navigation. */
	readonly description: string;
	readonly toc: readonly TocItem[];
}
