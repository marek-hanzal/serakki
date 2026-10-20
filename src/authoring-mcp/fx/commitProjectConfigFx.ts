import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { prepareProjectConfigFn } from "~/project-authoring/fn/prepareProjectConfigFn";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

/** Commits one complete MCP project-json candidate against the caller's read revision. */
export const commitProjectConfigFx = Effect.fn("commitProjectConfigFx")(function* ({
	config,
	notifyProjectChangedFn,
	project,
	repository,
	revision,
}: {
	readonly config: GameConfigSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly revision: number;
}) {
	if (revision !== project.revision)
		return yield* Effect.fail(
			new Error(
				`Revision ${revision} is stale; the open project is at revision ${project.revision}. Read project_json again before editing the project.`,
			),
		);
	const prepared = prepareProjectConfigFn({
		candidate: config,
		project,
	});
	if (prepared.issues.length > 0)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-config",
				message: `Project configuration was not saved: ${prepared.issueSummary}`,
			}),
		);
	const commit = yield* repository.replaceConfigFx({
		config: prepared.config,
		expectedRevision: revision,
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return commit;
});
