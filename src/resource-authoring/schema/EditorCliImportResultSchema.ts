import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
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
