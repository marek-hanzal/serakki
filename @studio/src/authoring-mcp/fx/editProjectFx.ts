import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { EditProjectInputSchema } from "~studio/authoring-mcp/schema/EditProjectInputSchema";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";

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
	yield* commitProjectConfigFx({
		config,
		notifyProjectChangedFn,
		project,
		repository,
	});
	return [
		"Edited project configuration.",
		`Project ID: ${project.projectId}`,
		`Replaced: ${Object.keys(input.patch).sort().join(", ")}`,
	].join("\n");
});
