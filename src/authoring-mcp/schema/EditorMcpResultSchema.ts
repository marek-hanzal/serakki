import { z } from "zod";

import { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";
import { ProjectRefreshResultSchema } from "~/authoring-mcp/schema/ProjectRefreshResultSchema";

/** Board settlement or completed source replacement from the trusted renderer. */
export const EditorMcpResultSchema = z
	.union([
		BoardCommandBatchResultSchema,
		ProjectRefreshResultSchema,
	])
	.meta({
		$id: "urn:serakki:schema:mcp:editor-result",
	});

export type EditorMcpResultSchema = typeof EditorMcpResultSchema;
export namespace EditorMcpResultSchema {
	export type Type = z.infer<EditorMcpResultSchema>;
}
