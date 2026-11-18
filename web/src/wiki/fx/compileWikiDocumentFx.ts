import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown, { defaultUrlTransform, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { readWikiDocumentFn } from "../fn/readWikiDocumentFn.ts";
import { readWikiUrlFn } from "../fn/readWikiUrlFn.ts";

/** Compile prose and its search projection together; the browser receives no Markdown parser. */
export const compileWikiDocumentFx = Effect.fn("compileWikiDocumentFx")(
	(file: string, slug: string) =>
		Effect.tryPromise({
			try: async () => {
				const markdown = await readFile(file, "utf8");
				const document = readWikiDocumentFn(markdown, slug);
				function WikiHeading({ children, node }: ComponentProps<"h1"> & ExtraProps) {
					const section = document.sections.find(
						(candidate) => candidate.startLine === node?.position?.start.line,
					);
					return createElement(
						node?.tagName ?? "h2",
						{
							id: section?.id,
						},
						children,
					);
				}
				const html = renderToStaticMarkup(
					createElement(
						ReactMarkdown,
						{
							skipHtml: true,
							remarkPlugins: [
								remarkGfm,
							],
							urlTransform: (url) => readWikiUrlFn(defaultUrlTransform(url), slug),
							components: {
								h1: WikiHeading,
								h2: WikiHeading,
								h3: WikiHeading,
								h4: WikiHeading,
								h5: WikiHeading,
								h6: WikiHeading,
							},
						},
						markdown,
					),
				);
				return {
					document,
					html,
				};
			},
			catch: (cause) => cause,
		}),
);
