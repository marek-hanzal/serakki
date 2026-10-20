import { z } from "zod";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { ProjectRecordSchema } from "~/project-authoring/schema/ProjectRecordSchema";

// Preserve canonical record checks while adding transport-only display metadata.
export const ProjectTransportSchema = ProjectRecordSchema.safeExtend({
	title: ProjectDescriptorSchema.shape.title,
}).refine(({ title, config }) => title === config.meta.title, {
	message: "Editor IPC metadata does not match the canonical project record.",
	path: [
		"title",
	],
});
export type ProjectTransportSchema = typeof ProjectTransportSchema;
export namespace ProjectTransportSchema {
	export type Type = z.infer<ProjectTransportSchema>;
}
