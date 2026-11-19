import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";

import type { SizeSchema } from "~/item-location/schema/SizeSchema";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";

/** Patches new-Space default dimensions; spaces retain their independent dimensions. */
export const editProjectLayoutFx = Effect.fn("editProjectLayoutFx")(function* ({
	defaultSpaceSize,
	notifyProjectChangedFn,
	project,
	repository,
}: {
	readonly defaultSpaceSize: SizeSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
}) {
	const meta = {
		...project.config.meta,
		defaultSpaceSize,
	};
	yield* commitProjectConfigFx({
		config: {
			...serializeGameConfigFn(project.config),
			meta,
		},
		notifyProjectChangedFn,
		project,
		repository,
	});
	return [
		"Edited project layout.",
		`Project ID: ${project.projectId}`,
		`Default Space size: ${meta.defaultSpaceSize.width} x ${meta.defaultSpaceSize.height}`,
	].join("\n");
});
