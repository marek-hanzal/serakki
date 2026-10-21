import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceImportLimit } from "~/resource-authoring/constant/ResourceImportLimit";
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
		projectId: IdSchema,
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
