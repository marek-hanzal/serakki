import { z } from "zod";

export const PlaylistSectionSearchSchema = z.object({
	section: z
		.enum([
			"overview",
			"delete",
		])
		.optional()
		.catch(undefined),
});

export namespace PlaylistSectionSearchSchema {
	export type Type = z.infer<typeof PlaylistSectionSearchSchema>;
}
