import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";

import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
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
	const transfer = Option.getOrUndefined(yield* Effect.serviceOption(EditorProjectTransfer));
	return yield* transfer?.importInstalledSerapackFx?.(packageId) ??
		Effect.fail(
			new ProjectRepositoryError({
				operation: "import-serapack",
				message: "Importing an installed game is unavailable in this Editor.",
			}),
		);
});
