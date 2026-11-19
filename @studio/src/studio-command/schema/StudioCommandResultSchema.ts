import { z } from "zod";

import { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";
import { ProjectRefreshResultSchema } from "~studio/project-authoring/schema/ProjectRefreshResultSchema";

/** Board settlement or completed source replacement from the trusted renderer. */
export const StudioCommandResultSchema = z
	.union([
		BoardCommandBatchResultSchema,
		ProjectRefreshResultSchema,
	])
	.meta({
		$id: "urn:serakki:schema:studio-result",
	});

export type StudioCommandResultSchema = typeof StudioCommandResultSchema;
export namespace StudioCommandResultSchema {
	export type Type = z.infer<StudioCommandResultSchema>;
}
