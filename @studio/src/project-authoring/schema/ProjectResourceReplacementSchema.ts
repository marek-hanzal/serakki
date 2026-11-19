import { z } from "zod";
import { ProjectResourceMetadataReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceMetadataReplacementSchema";
import { ProjectResourceFileReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceFileReplacementSchema";

/** Metadata or native file-backed content replacement. */
export const ProjectResourceReplacementSchema = z
	.union([
		ProjectResourceFileReplacementSchema,
		ProjectResourceMetadataReplacementSchema,
	])
	.meta({
		id: "ProjectResourceReplacementSchema",
		description: "Resource metadata with optional replacement content.",
	});

export type ProjectResourceReplacementSchema = typeof ProjectResourceReplacementSchema;

export namespace ProjectResourceReplacementSchema {
	export type Type = z.infer<ProjectResourceReplacementSchema>;
}
