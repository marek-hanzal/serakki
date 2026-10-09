import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";

/** Correlated native requests to the exact renderer owning the open Editor project. */
export const EditorMcpRequestSchema = z
	.discriminatedUnion("kind", [
		z
			.object({
				id: IdSchema,
				projectId: IdSchema,
				kind: z.literal("board"),
				commands: BoardCommandSchema.shape.commands,
			})
			.strict(),
		z
			.object({
				id: IdSchema,
				projectId: IdSchema,
				kind: z.literal("refresh"),
			})
			.strict(),
	])
	.meta({
		$id: "urn:serakki:schema:mcp:editor-request",
	});

export type EditorMcpRequestSchema = typeof EditorMcpRequestSchema;
export namespace EditorMcpRequestSchema {
	export type Type = z.infer<EditorMcpRequestSchema>;
}
