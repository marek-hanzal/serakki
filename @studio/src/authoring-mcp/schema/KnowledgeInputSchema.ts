import { z } from "zod";

import { KnowledgeTopicSchema } from "~studio/authoring-mcp/schema/KnowledgeTopicSchema";

const KnowledgeExcerptSchema = z
	.object({
		topic: KnowledgeTopicSchema,
		startLine: z.number().int().positive().describe("First line, numbered from 1, inclusive."),
		endLine: z
			.number()
			.int()
			.positive()
			.describe("Last line, inclusive; must be >= startLine and within the topic document."),
	})
	.strict()
	.refine((value) => value.endLine >= value.startLine, {
		path: [
			"endLine",
		],
		message: "endLine must be >= startLine.",
	});

export const KnowledgeInputSchema = z
	.object({
		topic: KnowledgeTopicSchema.optional().describe(
			"Read one complete topic. Authoring and gameplay are indexes linking focused subtopics such as authoring-spaces. Omit both topic and excerpts for the overview.",
		),
		excerpts: z
			.array(KnowledgeExcerptSchema)
			.min(1)
			.max(12)
			.optional()
			.describe(
				"Read up to 12 exact ranges across one or more topics. Overlapping ranges in a topic are merged. Cannot be combined with topic.",
			),
	})
	.strict()
	.refine(
		(value) => value.topic === undefined || value.excerpts === undefined,
		"Choose topic or excerpts, not both.",
	)
	.meta({
		$id: "urn:serakki:schema:mcp:knowledge-input",
		title: "Knowledge topic or excerpts input",
		description:
			"Complete topic or exact line ranges. Lines are 1-based and inclusive. Combined output is capped at 32 KiB; invalid ranges or oversized output fail without partial content.",
		not: {
			required: [
				"topic",
				"excerpts",
			],
		},
		"x-serakki-canonical-validation": [
			"ordered-line-range",
			"topic-line-bounds",
		],
	});
export type KnowledgeInputSchema = typeof KnowledgeInputSchema;
export namespace KnowledgeInputSchema {
	export type Type = z.output<KnowledgeInputSchema>;
}
