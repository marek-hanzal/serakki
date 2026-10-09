import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** A completed renderer Refresh, including source identity and inventory counts. */
export const ProjectRefreshResultSchema = z
	.object({
		status: z.literal("refreshed"),
		projectId: IdSchema,
		revision: NonNegativeIntegerSchema,
		itemCount: NonNegativeIntegerSchema,
		resourceCount: NonNegativeIntegerSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:project-refresh-result",
	});

export type ProjectRefreshResultSchema = typeof ProjectRefreshResultSchema;
export namespace ProjectRefreshResultSchema {
	export type Type = z.infer<ProjectRefreshResultSchema>;
}
