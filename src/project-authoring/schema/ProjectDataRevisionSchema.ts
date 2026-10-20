import { z } from "zod";

export const ProjectDataRevisionSchema = z.number().int().nonnegative();
export type ProjectDataRevisionSchema = typeof ProjectDataRevisionSchema;
export namespace ProjectDataRevisionSchema {
	export type Type = z.infer<ProjectDataRevisionSchema>;
}
