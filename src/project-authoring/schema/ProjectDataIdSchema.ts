import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ProjectDataIdSchema = z
	.object({
		projectId: IdSchema,
	})
	.strict();
export type ProjectDataIdSchema = typeof ProjectDataIdSchema;
export namespace ProjectDataIdSchema {
	export type Type = z.infer<ProjectDataIdSchema>;
}
