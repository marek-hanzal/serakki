import { z } from "zod";

export const KnowledgeSearchInputSchema = z
	.object({
		queries: z
			.array(z.string().trim().min(1).max(200))
			.min(1)
			.max(6)
			.describe(
				"1–6 alternative fuzzy queries across all topics. Each runs independently; results are interleaved by rank and deduplicated. Prefer short English phrases matching handbook terminology.",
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
			"Find handbook sections by headings, Hint terms and content. Returns topic, exact inclusive line ranges, matched query numbers and short source previews for knowledge excerpt reads.",
	});
export type KnowledgeSearchInputSchema = typeof KnowledgeSearchInputSchema;
export namespace KnowledgeSearchInputSchema {
	export type Type = z.output<KnowledgeSearchInputSchema>;
}
