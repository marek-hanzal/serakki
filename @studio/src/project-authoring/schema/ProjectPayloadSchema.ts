import { z } from "zod";
import { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { ProjectTransportSchema } from "~studio/project-authoring/schema/ProjectTransportSchema";
import { materializeProjectRecordFn } from "~studio/project-authoring/fn/materializeProjectRecordFn";

export const ProjectPayloadSchema = ProjectTransportSchema.safeExtend({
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
