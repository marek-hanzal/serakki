import { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { ProjectRecordSchema } from "~studio/project-authoring/schema/ProjectRecordSchema";

// Preserve canonical record checks while adding transport-only display metadata.
export const ProjectTransportSchema = ProjectRecordSchema.safeExtend({
	title: ProjectDescriptorSchema.shape.title,
}).refine(({ title, config }) => title === config.meta.title, {
	message: "Studio IPC metadata does not match the canonical project record.",
	path: [
		"title",
	],
});
