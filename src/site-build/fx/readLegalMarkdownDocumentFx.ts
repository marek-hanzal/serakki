import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { parse } from "yaml";
import { z } from "zod";
import type { LegalDocumentContent } from "~/legal-document/type/LegalDocumentContent.ts";

const LegalMetadataSchema = z.strictObject({
	title: z.string().min(1),
	version: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	description: z.string().min(1),
	downloadNotice: z.string().min(1).optional(),
});

/** Parse the authored Markdown at build time; browsers receive data and native HTML. */
export const readLegalMarkdownDocumentFx = Effect.fn("readLegalMarkdownDocumentFx")(
	(file: string) =>
		Effect.tryPromise({
			try: async (): Promise<LegalDocumentContent> => {
				const source = await readFile(file, "utf8");
				const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
				if (!frontmatter) throw new Error(`Missing legal document metadata: ${file}`);
				const metadata = LegalMetadataSchema.parse(parse(frontmatter[1]));
				const [preamble, ...blocks] = source.slice(frontmatter[0].length).split(/^## /m);
				const sections = blocks.map((block) => {
					const newline = block.indexOf("\n");
					const title = (newline < 0 ? block : block.slice(0, newline)).trim();
					return {
						id: title
							.toLowerCase()
							.replace(/[^a-z0-9]+/g, "-")
							.replace(/^-|-$/g, ""),
						title,
						markdown: newline < 0 ? "" : block.slice(newline + 1).trim(),
					};
				});
				if (
					sections.length === 0 ||
					new Set(sections.map((section) => section.id)).size !== sections.length
				)
					throw new Error(`Legal document needs uniquely named sections: ${file}`);
				return {
					...metadata,
					preamble: preamble.trim(),
					sections,
				};
			},
			catch: (cause) => cause,
		}),
);
