import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceImportLimit } from "~/resource-authoring/constant/ResourceImportLimit";

/** Private local CLI transport; resource bytes stay in native files. */
export const EditorCliImportSchema = z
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
			"music",
			"sfx",
		]),
	})
	.strict();
export type EditorCliImportSchema = typeof EditorCliImportSchema;
export namespace EditorCliImportSchema {
	export type Type = z.infer<EditorCliImportSchema>;
}

export const EditorCliImportResultSchema = z
	.object({
		resources: z
			.object({
				uid: IdSchema,
				title: z.string(),
			})
			.strict()
			.array()
			.min(1),
	})
	.strict();
export type EditorCliImportResultSchema = typeof EditorCliImportResultSchema;
export namespace EditorCliImportResultSchema {
	export type Type = z.infer<EditorCliImportResultSchema>;
}
