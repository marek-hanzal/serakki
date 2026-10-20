import { z } from "zod";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { ProjectTransportSchema } from "~/project-authoring/schema/ProjectTransportSchema";
import { materializeProjectRecordFn } from "~/project-authoring/fn/materializeProjectRecordFn";

export const ProjectPayloadSchema = ProjectTransportSchema.safeExtend({
	resources: ProjectResourceSchema.array(),
}).transform((project) => {
	const resources: ReadonlyArray<ProjectResourceSchema.Type> = project.resources
		.map((resource) => ({
			...resource,
		}))
		.sort((left, right) => left.uid.localeCompare(right.uid));
	return {
		...materializeProjectRecordFn(project),
		resources,
	};
});

export type ProjectPayloadSchema = typeof ProjectPayloadSchema;

export namespace ProjectPayloadSchema {
	export type Type = z.infer<ProjectPayloadSchema>;
}
