import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { ResourceImportLimit } from "~studio/resource-authoring/constant/ResourceImportLimit";
/** Private local CLI transport; resource bytes stay in native files. */
export const StudioCliImportSchema = z
	.object({
		files: z
			.object({
				name: z.string().min(1),
				path: z.string().min(1),
			})
			.strict()
			.array()
			.min(1)
			.max(ResourceImportLimit),
		projectId: OpaqueIdSchema,
		type: z.enum([
			"artwork",
			"image",
		]),
	})
	.strict();

export type StudioCliImportSchema = typeof StudioCliImportSchema;

export namespace StudioCliImportSchema {
	export type Type = z.infer<StudioCliImportSchema>;
}
