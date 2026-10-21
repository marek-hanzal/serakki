import { z } from "zod";

/** Serializable result of one completed Studio JSON source export. */
export const StudioSourceExportSchema = z
	.object({
		json: z.number().int().positive(),
		resources: z.number().int().nonnegative(),
		revision: z.number().int().nonnegative(),
		root: z.string().min(1),
	})
	.strict();

export type StudioSourceExportSchema = typeof StudioSourceExportSchema;

export namespace StudioSourceExportSchema {
	export type Type = z.infer<StudioSourceExportSchema>;
}
