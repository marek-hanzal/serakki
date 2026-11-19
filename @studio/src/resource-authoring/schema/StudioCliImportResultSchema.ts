import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
export const StudioCliImportResultSchema = z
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

export type StudioCliImportResultSchema = typeof StudioCliImportResultSchema;

export namespace StudioCliImportResultSchema {
	export type Type = z.infer<StudioCliImportResultSchema>;
}
