import { z } from "zod";

import { BoardCommandBatchResultSchema } from "~/studio-board/schema/BoardCommandBatchResultSchema";
import { ProjectRefreshResultSchema } from "~/authoring-mcp/schema/ProjectRefreshResultSchema";

/** Board settlement or completed source replacement from the trusted renderer. */
export const StudioMcpResultSchema = z
	.union([
		BoardCommandBatchResultSchema,
		ProjectRefreshResultSchema,
	])
	.meta({
		$id: "urn:serakki:schema:mcp:studio-result",
	});

export type StudioMcpResultSchema = typeof StudioMcpResultSchema;
export namespace StudioMcpResultSchema {
	export type Type = z.infer<StudioMcpResultSchema>;
}
