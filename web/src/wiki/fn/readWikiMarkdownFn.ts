import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { match, P } from "ts-pattern";
import { readWikiUrlFn } from "./readWikiUrlFn.ts";

/** Rewrite actual Markdown links, including references and linked images, while preserving fenced examples. */
export const readWikiMarkdownFn = (markdown: string, slug: string): string => {
	const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
	type Node = typeof tree | (typeof tree)["children"][number];
	const rewriteNodeFn = (node: Node): string => {
		const start = node.position?.start.offset ?? 0;
		const end = node.position?.end.offset ?? start;
		const title = match(node)
			.with(
				{
					title: P.select(P.string),
				},
				(value) => ` ${JSON.stringify(value)}`,
			)
			.otherwise(() => "");
		return match(node)
			.with(
				{
					type: "link",
				},
				(link) =>
					`[${link.children.map(rewriteNodeFn).join("")}](<${readWikiUrlFn(link.url, slug, "markdown")}>${title})`,
			)
			.with(
				{
					type: "image",
				},
				(image) =>
					`![${(image.alt ?? "").replace(/[\\\[\]]/g, "\\$&")}](<${readWikiUrlFn(image.url, slug, "markdown")}>${title})`,
			)
			.with(
				{
					type: "definition",
				},
				(definition) =>
					`[${definition.label ?? definition.identifier}]: <${readWikiUrlFn(definition.url, slug, "markdown")}>${title}`,
			)
			.with(
				{
					children: P.select(),
				},
				(children) => {
					let text = markdown.slice(start, end);
					for (const child of children.toReversed()) {
						const childStart = child.position?.start.offset;
						const childEnd = child.position?.end.offset;
						if (childStart === undefined || childEnd === undefined) continue;
						text =
							text.slice(0, childStart - start) +
							rewriteNodeFn(child) +
							text.slice(childEnd - start);
					}
					return text;
				},
			)
			.otherwise(() => markdown.slice(start, end));
	};
	return rewriteNodeFn(tree);
};
