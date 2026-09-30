import { Effect } from "effect";

import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";

const readProjectDescriptorFn = (project: {
	readonly projectId: string;
	readonly title: string;
	readonly version: unknown;
	readonly createdAtMs: number;
	readonly updatedAtMs: number;
}) =>
	ProjectDescriptorSchema.parse({
		projectId: project.projectId,
		title: project.title,
		version: project.version,
		createdAtMs: project.createdAtMs,
		updatedAtMs: project.updatedAtMs,
	});

/** Opens a matching project or asks main to stream-import the installed Serapack. */
export const openEditorSerapackFx = Effect.fn("openEditorSerapackFx")(function* (
	packageId: string,
) {
	const repository = yield* ProjectRepository;
	const existing = yield* repository.readProjectFx(packageId);
	if (existing !== null) return readProjectDescriptorFn(existing);
	const host = yield* EditorProjectHost;
	return yield* host.importInstalledSerapackFx(packageId);
});
