import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ProjectResourceMetadataReplacementSchema } from "~/project-authoring/schema/ProjectResourceMetadataReplacementSchema";

export const ProjectResourceFileReplacementSchema = ProjectResourceMetadataReplacementSchema.extend(
	{
		path: z.string().min(1),
		size: NonNegativeIntegerSchema,
	},
);

export type ProjectResourceFileReplacementSchema = typeof ProjectResourceFileReplacementSchema;

export namespace ProjectResourceFileReplacementSchema {
	export type Type = z.infer<ProjectResourceFileReplacementSchema>;
}
