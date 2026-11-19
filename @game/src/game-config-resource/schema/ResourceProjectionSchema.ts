import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";

/** A host-backed typed Resource reference; binary bodies are not part of the project projection. */
export const ResourceProjectionSchema = z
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

export type ResourceProjectionSchema = typeof ResourceProjectionSchema;
export namespace ResourceProjectionSchema {
	export type Type = z.infer<ResourceProjectionSchema>;
}
