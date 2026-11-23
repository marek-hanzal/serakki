import { z } from "zod";
import { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { ProjectRecordSchema } from "~studio/project-authoring/schema/ProjectRecordSchema";
import { materializeProjectRecordFn } from "~studio/project-authoring/fn/materializeProjectRecordFn";

export const ProjectPayloadSchema = ProjectRecordSchema.safeExtend({
	resources: ResourceProjectionSchema.array(),
}).transform((project) => {
	const resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>> = project.resources
		.map((resource) => ({
			...resource,
		}))
		.sort((left, right) => left.uid - right.uid);
	return {
		...materializeProjectRecordFn(project),
		resources,
	};
});

export type ProjectPayloadSchema = typeof ProjectPayloadSchema;

export namespace ProjectPayloadSchema {
	export type Type = z.infer<ProjectPayloadSchema>;
}
