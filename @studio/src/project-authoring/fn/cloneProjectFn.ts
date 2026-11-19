import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

/** Detaches the valid repository projection before handing it to a caller. */
export const cloneProjectFn = (project: ProjectPayloadSchema.Type): ProjectPayloadSchema.Type => ({
	...project,
	config: structuredClone(project.config),
	version: {
		...project.version,
	},
	resources: project.resources.map((resource) => ({
		...resource,
		...(resource.pack === undefined
			? {}
			: {
					pack: {
						...resource.pack,
					},
				}),
	})),
});
