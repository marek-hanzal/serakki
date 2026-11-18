import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { readWikiDocumentFn } from "../fn/readWikiDocumentFn.ts";
import { serakkiIdentity } from "../../../../@game/src/serakki-brand/constant/serakkiIdentity.ts";

const sourceRoot = fileURLToPath(new URL("../../../../wiki/", import.meta.url));

/** Generate the public wiki's llms index; mise copies authored Markdown unchanged. */
export const writeWikiPublicationFx = Effect.fn("writeWikiPublicationFx")((publicRoot: string) =>
	Effect.tryPromise({
		try: async () => {
			const entries = await readdir(sourceRoot, {
				recursive: true,
				withFileTypes: true,
			});
			const documents: Array<{
				slug: string;
				title: string;
			}> = [];
			for (const entry of entries) {
				if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
				const source = join(entry.parentPath, entry.name);
				const path = relative(sourceRoot, source).split(sep).join("/");
				if (path.startsWith("_internal/")) continue;
				const markdown = await readFile(source, "utf8");
				const document = readWikiDocumentFn(markdown, path.slice(0, -3));
				documents.push({
					slug: document.slug,
					title: document.title,
				});
			}
			documents.sort((first, second) => first.slug.localeCompare(second.slug));
			await mkdir(join(publicRoot, "wiki"), { recursive: true });
			await writeFile(
				join(publicRoot, "wiki/llms.txt"),
				[
					"# Serakki knowledge",
					"",
					"> Player guides, Studio instructions, and practical examples. Search for a topic, then read only the relevant Markdown sections.",
					"",
					"",
					"## Documents",
					"",
					...documents.map(
						(document) =>
							`- [${document.title}](${serakkiIdentity.origin}/wiki/${document.slug}.md)`,
					),
					"",
				].join("\n"),
				"utf8",
			);
		},
		catch: (cause) => cause,
	}),
);
