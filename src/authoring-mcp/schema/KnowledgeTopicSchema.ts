import { z } from "zod";

export const KnowledgeTopicSchema = z.enum([
	"overview",
	"authoring",
	"gameplay",
	"patterns",
	"board",
]);

export type KnowledgeTopicSchema = typeof KnowledgeTopicSchema;

export namespace KnowledgeTopicSchema {
	export type Type = z.infer<KnowledgeTopicSchema>;
}
