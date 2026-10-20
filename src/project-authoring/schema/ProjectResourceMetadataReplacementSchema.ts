import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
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
