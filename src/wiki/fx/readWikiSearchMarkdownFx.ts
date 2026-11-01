import { Effect } from "effect";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { wikiCatalog } from "../constant/wikiCatalog";
import { readWikiSearchCandidatesFn } from "../fn/readWikiSearchCandidatesFn";
import { readWikiMarkdownFn } from "../fn/readWikiMarkdownFn";

const sources = import.meta.glob<string>(
	[
		"/wiki/**/*.md",
		"!/wiki/_internal/**",
	],
	{
		query: "?raw",
		import: "default",
	},
);
const byteLimit = 16 * 1024;

/** Return selected source sections, not an LLM-generated answer or a whole-corpus dump. */
export const readWikiSearchMarkdownFx = Effect.fn("readWikiSearchMarkdownFx")(function* (
	query: string,
	limit: number,
) {
	const searchFn = createFuzzySearchFn({
		candidates: readWikiSearchCandidatesFn(wikiCatalog.documents),
	});
	const results = searchFn(query);
	const blocks = [
		`# Serakki knowledge search\n\nQuery: ${JSON.stringify(query)}\n\n${results.length} matching sections. Results contain source excerpts; follow the Markdown links for complete documents.`,
	];
	let returned = 0;
	for (const { document, section } of results.slice(0, limit)) {
		const loadSourceFn = sources[`/wiki/${document.slug}.md`];
		if (loadSourceFn === undefined) continue;
		const source = yield* Effect.promise(loadSourceFn);
		const excerpt = source
			.split(/\r?\n/)
			.slice(section.startLine - 1, section.endLine)
			.join("\n");
		const address = `/wiki/${document.slug}#${section.id}`;
		const links = `[Article](${address}) · [Full Markdown](/wiki/${document.slug}.md)\n\nSource: ${document.slug}.md, lines ${section.startLine}–${section.endLine}.`;
		const body = readWikiMarkdownFn(excerpt, document.slug);
		const full = `## ${section.path.join(" / ")}\n\n${links}\n\n${body}`;
		const available =
			byteLimit - new TextEncoder().encode(blocks.join("\n\n")).byteLength - 256;
		const fits = new TextEncoder().encode(full).byteLength <= available;
		const block = fits
			? full
			: `## ${section.path.join(" / ")}\n\n${links}\n\nThis section exceeds the remaining response budget. Read the linked Markdown document.`;
		if (new TextEncoder().encode(block).byteLength > available) break;
		blocks.push(block);
		returned++;
	}
	blocks.push(
		`---\nReturned ${returned} of ${results.length} matching sections. Response limit: 16 KiB; requested result limit: ${limit}.`,
	);
	return blocks.join("\n\n");
});
