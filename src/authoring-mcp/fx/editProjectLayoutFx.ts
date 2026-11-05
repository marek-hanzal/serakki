import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";

import type { SizeSchema } from "~/item-location/schema/SizeSchema";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";

/** Patches new-Space default dimensions; spaces retain their independent dimensions. */
export const editProjectLayoutFx = Effect.fn("editProjectLayoutFx")(function* ({
	defaultSpaceSize,
	notifyProjectChangedFn,
	project,
	repository,
	revision,
}: {
	readonly defaultSpaceSize: SizeSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly revision: number;
}) {
	if (revision !== project.revision)
		return yield* Effect.fail(
			new Error(
				`Revision ${revision} is stale; the open project is at revision ${project.revision}. Read project_json again before editing the project layout.`,
			),
		);
	const meta = {
		...project.config.meta,
		defaultSpaceSize,
	};
	const commit = yield* commitProjectConfigFx({
		config: {
			...serializeGameConfigFn(project.config),
			meta,
		},
		notifyProjectChangedFn,
		project,
		repository,
		revision,
	});
	return [
		"Edited project layout.",
		`Project ID: ${project.projectId}`,
		`Revision: ${commit.revision}`,
		`Default Space size: ${meta.defaultSpaceSize.width} x ${meta.defaultSpaceSize.height}`,
	].join("\n");
});
