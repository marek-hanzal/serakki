import { z } from "zod";

import { KnowledgeTopicSchema } from "~studio/authoring-mcp/schema/KnowledgeTopicSchema";

export const KnowledgeInputSchema = z
	.object({
		topic: KnowledgeTopicSchema.default("overview").describe(
			"Topic to read. Omitted: the overview with an index of every topic and its sections.",
		),
		section: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe(
				'One heading of the topic, matched case-insensitively by its title or by its trailing heading path joined with " > " (for example "Music and SFX" or "Project sections, audio and initial Spaces > Music and SFX"). Returns that heading with its subsections.',
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:knowledge-input",
		title: "Knowledge read input",
		description: "One complete handbook topic, or one section of it, as plain Markdown.",
	});
export type KnowledgeInputSchema = typeof KnowledgeInputSchema;
export namespace KnowledgeInputSchema {
	export type Type = z.output<KnowledgeInputSchema>;
}
