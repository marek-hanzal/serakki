import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { prepareProjectConfigFn } from "~studio/project-authoring/fn/prepareProjectConfigFn";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";

/** Commits one complete MCP project-json candidate against the locked MCP publication. */
export const commitProjectConfigFx = Effect.fn("commitProjectConfigFx")(function* ({
	config,
	notifyProjectChangedFn,
	project,
	repository,
}: {
	readonly config: GameConfigSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
}) {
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
	yield* repository.replaceConfigFx({
		config: prepared.config,
		expectedRevision: project.revision,
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
});
