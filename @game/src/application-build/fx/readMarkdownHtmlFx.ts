import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown, { type ExtraProps } from "react-markdown";

function readHeadingTextFn(node: NonNullable<ExtraProps["node"]>): string {
	return node.children
		.map((child) => {
			if (child.type === "text") return child.value;
			if (child.type === "element") return readHeadingTextFn(child);
			return "";
		})
		.join("");
}

function MarkdownHeading({ children, node }: ComponentProps<"h1"> & ExtraProps) {
	const id = node
		? readHeadingTextFn(node)
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-|-$/g, "")
		: undefined;
	return createElement(
		node?.tagName ?? "h1",
		{
			id,
		},
		children,
	);
}

/** Compile repository Markdown before runtime; headings retain stable fragment links without a ToC. */
export const readMarkdownHtmlFx = Effect.fn("readMarkdownHtmlFx")((file: string) =>
	Effect.tryPromise({
		try: async () =>
			renderToStaticMarkup(
				createElement(
					ReactMarkdown,
					{
						skipHtml: true,
						components: {
							h1: MarkdownHeading,
							h2: MarkdownHeading,
							h3: MarkdownHeading,
							h4: MarkdownHeading,
							h5: MarkdownHeading,
							h6: MarkdownHeading,
						},
					},
					await readFile(file, "utf8"),
				),
			),
		catch: (cause) => cause,
	}),
);
