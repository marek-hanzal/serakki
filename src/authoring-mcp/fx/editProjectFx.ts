import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { EditProjectInputSchema } from "~/authoring-mcp/schema/EditProjectInputSchema";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";

/** Replaces supplied whole project sections and exact-pins the read-to-commit revision. */
export const editProjectFx = Effect.fn("editProjectFx")(function* ({
	input,
	notifyProjectChangedFn,
	project,
	repository,
}: {
	readonly input: EditProjectInputSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
}) {
	const { music, sfx, cursors, ...patch } = input.patch;
	const config = {
		...serializeGameConfigFn(project.config),
		...patch,
		meta:
			input.patch.meta === undefined
				? project.config.meta
				: {
						...input.patch.meta,
						id: project.config.meta.id,
					},
	};
	if (music === null) delete config.music;
	else if (music !== undefined) config.music = music;
	if (sfx === null) delete config.sfx;
	else if (sfx !== undefined) config.sfx = sfx;
	if (cursors !== undefined) config.cursors = cursors;
	const commit = yield* commitProjectConfigFx({
		config,
		notifyProjectChangedFn,
		project,
		repository,
		revision: input.revision,
	});
	return [
		"Edited project configuration.",
		`Project ID: ${project.projectId}`,
		`Revision: ${commit.revision}`,
		`Replaced: ${Object.keys(input.patch).sort().join(", ")}`,
	].join("\n");
});
