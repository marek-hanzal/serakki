import { z } from "zod";

export const ProjectPersistenceStatusSchema = z
	.object({
		pending: z.boolean(),
		error: z.string().optional(),
	})
	.strict();
export type ProjectPersistenceStatusSchema = typeof ProjectPersistenceStatusSchema;
export namespace ProjectPersistenceStatusSchema {
	export type Type = z.infer<ProjectPersistenceStatusSchema>;
}
