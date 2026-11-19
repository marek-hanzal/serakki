import { z } from "zod";

import { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { ProjectOwnershipSchema } from "~studio/project-authoring/schema/ProjectOwnershipSchema";

/** One fully admitted project or one cataloged directory blocked by complete validation. */
export const ProjectCandidateSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal("valid"),
				ownership: ProjectOwnershipSchema,
				project: ProjectDescriptorSchema,
				iconUrl: z.string().optional(),
			})
			.strict(),
		z
			.object({
				type: z.literal("invalid"),
				root: z.string().min(1),
				title: z.string().min(1),
				validationError: z.string().min(1),
			})
			.strict(),
	])
	.meta({
		id: "StudioProjectCandidateSchema",
		description: "One valid or blocked Studio project directory discovered by the catalog.",
	});

export type ProjectCandidateSchema = typeof ProjectCandidateSchema;
export namespace ProjectCandidateSchema {
	export type Type = z.infer<ProjectCandidateSchema>;
}
