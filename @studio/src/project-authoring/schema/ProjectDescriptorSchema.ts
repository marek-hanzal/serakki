import { z } from "zod";

import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";

/** Stable repository-backed identity used by Studio discovery and navigation. */
export const ProjectDescriptorSchema = z
	.object({
		projectId: OpaqueIdSchema,
		title: z.string(),
		version: VersionPartsSchema,
		createdAtMs: z.number().int().nonnegative(),
		updatedAtMs: z.number().int().nonnegative(),
	})
	.strict()
	.meta({
		id: "StudioProjectDescriptorSchema",
		description: "Stable repository-backed identity used by Studio discovery and navigation.",
	});

export type ProjectDescriptorSchema = typeof ProjectDescriptorSchema;
export namespace ProjectDescriptorSchema {
	export type Type = z.infer<ProjectDescriptorSchema>;
}
