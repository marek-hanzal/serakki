declare module "*.md" {
	import type { MDXContent } from "mdx/types";
	const Markdown: MDXContent;
	export default Markdown;
}
