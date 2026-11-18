import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";

/** A host-backed typed Resource reference; binary bodies are not part of the project projection. */
export const ProjectResourceSchema = z
	.object({
		uid: IdSchema,
		type: ResourceTypeSchema,
		title: ResourceMetadataSchema.shape.title,
		size: z.number().int().nonnegative(),
		version: z.string().min(1),
		pack: z
			.object({
				size: z.number().int().nonnegative(),
				version: z.string().min(1),
			})
			.strict()
			.optional(),
	})
	.strict();

export type ProjectResourceSchema = typeof ProjectResourceSchema;
export namespace ProjectResourceSchema {
	export type Type = z.infer<ProjectResourceSchema>;
}
