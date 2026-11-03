import { z } from "zod";

export const KnowledgeSearchInputSchema = z
	.object({
		queries: z
			.array(z.string().trim().min(1).max(200))
			.min(1)
			.max(6)
			.describe(
				"1–6 alternative English queries across all topics. Each runs independently; shared terms rank headings, Hint terms and content without requiring every word. Results interleave by rank and deduplicate. Queries without lexical matches use fuzzy fallback.",
			),
		limit: z
			.number()
			.int()
			.min(1)
			.max(12)
			.default(6)
			.describe(
				"Maximum distinct sections to show. Discovery output is capped at 8 KiB and reports omitted matches.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:knowledge-search-input",
		title: "Knowledge section discovery input",
		description:
			"Find handbook sections by headings, Hint terms and content. Returns direct complete-topic read calls, exact inclusive line ranges, matched query numbers and short source previews.",
	});
export type KnowledgeSearchInputSchema = typeof KnowledgeSearchInputSchema;
export namespace KnowledgeSearchInputSchema {
	export type Type = z.output<KnowledgeSearchInputSchema>;
}
