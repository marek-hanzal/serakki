import { z } from "zod";

/** Display metadata composed by source snapshot and compiled resource inventories; each containing record owns UID. */
export const ResourceMetadataSchema = z
	.object({
		title: z.string().trim().min(1, "Title is required."),
	})
	.strict()
	.meta({
		id: "ResourceMetadataSchema",
		description: "The display title for one resource.",
	});

export type ResourceMetadataSchema = typeof ResourceMetadataSchema;

export namespace ResourceMetadataSchema {
	export type Type = z.infer<ResourceMetadataSchema>;
}
