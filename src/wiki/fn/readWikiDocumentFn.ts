import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { match, P } from "ts-pattern";
import type { WikiDocument } from "../type/WikiDocument.ts";

/** One Markdown grammar owns discovery, heading addresses and the visible table of contents. */
export const readWikiDocumentFn = (markdown: string, slug: string): WikiDocument => {
	const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
	type Node = typeof tree | (typeof tree)["children"][number];
	const readTextFn = (node: Node): string =>
		match(node)
			.with(
				{
					type: "html",
				},
				() => "",
			)
			.with(
				{
					value: P.select(P.string),
				},
				(value) => value,
			)
			.with(
				{
					children: P.select(),
				},
				(children) => children.map(readTextFn).join(" "),
			)
			.with(
				{
					type: "image",
				},
				(image) => image.alt ?? "",
			)
			.otherwise(() => "");
	const sections: Array<{
		id: string;
		title: string;
		depth: number;
		path: string[];
		text: string;
		startLine: number;
		endLine: number;
	}> = [];
	const ancestors: Array<{
		depth: number;
		title: string;
	}> = [];
	const ids = new Map<string, number>();
	for (const node of tree.children) {
		if (node.type === "heading") {
			const title = readTextFn(node);
			const base =
				title
					.toLowerCase()
					.replace(/[^a-z0-9]+/g, "-")
					.replace(/^-|-$/g, "") || "section";
			const occurrence = ids.get(base) ?? 0;
			ids.set(base, occurrence + 1);
			while (ancestors.length && (ancestors.at(-1)?.depth ?? 0) >= node.depth)
				ancestors.pop();
			ancestors.push({
				depth: node.depth,
				title,
			});
			sections.push({
				id: occurrence === 0 ? base : `${base}-${occurrence}`,
				title,
				depth: node.depth,
				path: ancestors.map((ancestor) => ancestor.title),
				text: "",
				startLine: node.position?.start.line ?? 1,
				endLine: node.position?.end.line ?? 1,
			});
		} else {
			const section = sections.at(-1);
			if (section !== undefined) {
				section.text = `${section.text} ${readTextFn(node)}`.trim();
				section.endLine = node.position?.end.line ?? section.endLine;
			}
		}
	}
	return {
		slug,
		title: sections[0]?.title ?? slug,
		sections,
	};
};
