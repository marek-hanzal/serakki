import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { readWikiMarkdownFn } from "../fn/readWikiMarkdownFn.ts";
import { readWikiDocumentFn } from "../fn/readWikiDocumentFn.ts";
import { serakkiIdentity } from "../../../../@game/src/serakki-brand/constant/serakkiIdentity.ts";

const sourceRoot = fileURLToPath(new URL("../../../../wiki/", import.meta.url));

/** Publish the source tree and its media together; generated search data is never an authored document. */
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
				if (
					!entry.isFile() ||
					entry.name === "navigation.json" ||
					entry.name === ".DS_Store"
				)
					continue;
				const source = join(entry.parentPath, entry.name);
				const path = relative(sourceRoot, source).split(sep).join("/");
				if (path.startsWith("_internal/")) continue;
				const target = join(publicRoot, "wiki", path);
				await mkdir(dirname(target), {
					recursive: true,
				});
				if (path.endsWith(".md")) {
					const markdown = await readFile(source, "utf8");
					const document = readWikiDocumentFn(markdown, path.slice(0, -3));
					await writeFile(target, readWikiMarkdownFn(markdown, document.slug), "utf8");
					documents.push({
						slug: document.slug,
						title: document.title,
					});
				} else {
					await copyFile(source, target);
				}
			}
			documents.sort((first, second) => first.slug.localeCompare(second.slug));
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
