import type { TocItem } from "rehype-mdx-toc";

export interface WikiDocument {
	readonly slug: string;
	readonly title: string;
	readonly toc: readonly TocItem[];
}
