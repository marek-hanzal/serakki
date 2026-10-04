import { z } from "zod";

/** Resource sidecar shared by source files and Serapack entries; the containing identity owns UID. */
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
