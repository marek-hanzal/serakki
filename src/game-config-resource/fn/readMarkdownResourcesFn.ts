import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { match } from "ts-pattern";
import { readMarkdownResourceFn } from "./readMarkdownResourceFn";

/** Shares the renderer's Markdown grammar; code, ordinary links and unused definitions are not images. */
export const readMarkdownResourcesFn = (markdown: string): readMarkdownResourceFn.Reference[] => {
	const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
	type Node = typeof tree | (typeof tree)["children"][number];
	const pending: Node[] = [
		tree,
	];
	const definitions = new Map<string, string>();
	const footnotes = new Map<
		string,
		Extract<
			Node,
			{
				type: "footnoteDefinition";
			}
		>
	>();
	while (pending.length > 0) {
		const node = pending.pop();
		if (node === undefined) continue;
		if (node.type === "definition" && !definitions.has(node.identifier))
			definitions.set(node.identifier, node.url);
		if (node.type === "footnoteDefinition" && !footnotes.has(node.identifier))
			footnotes.set(node.identifier, node);
		if ("children" in node) pending.push(...node.children.toReversed());
	}
	const references = new Map<string, readMarkdownResourceFn.Reference>();
	const reachedFootnotes = new Set<string>();
	pending.push(tree);
	while (pending.length > 0) {
		const node = pending.pop();
		if (node === undefined || node.type === "footnoteDefinition") continue;
		if (node.type === "footnoteReference" && !reachedFootnotes.has(node.identifier)) {
			reachedFootnotes.add(node.identifier);
			pending.push(...(footnotes.get(node.identifier)?.children.toReversed() ?? []));
		}
		if ("children" in node) pending.push(...node.children.toReversed());
		const url = match(node)
			.with(
				{
					type: "image",
				},
				(image) => image.url,
			)
			.with(
				{
					type: "imageReference",
				},
				(image) => definitions.get(image.identifier),
			)
			.otherwise(() => undefined);
		const reference = url === undefined ? undefined : readMarkdownResourceFn(url);
		if (reference !== undefined)
			references.set(
				JSON.stringify([
					reference.resourceType,
					reference.resourceUid,
				]),
				reference,
			);
	}
	return Array.from(references.values());
};
