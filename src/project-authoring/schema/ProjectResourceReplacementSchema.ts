import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export const ProjectResourceMetadataReplacementSchema = z
	.object({
		uid: IdSchema,
		type: ResourceTypeSchema,
		title: z.string().trim().min(1),
	})
	.strict();
export type ProjectResourceMetadataReplacementSchema =
	typeof ProjectResourceMetadataReplacementSchema;
export namespace ProjectResourceMetadataReplacementSchema {
	export type Type = z.infer<ProjectResourceMetadataReplacementSchema>;
}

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
