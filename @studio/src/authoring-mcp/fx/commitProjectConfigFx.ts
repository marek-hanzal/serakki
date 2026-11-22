import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { readProjectIntroductionFn } from "~studio/project-authoring/fn/readProjectIntroductionFn";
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
	const introduction = readProjectIntroductionFn(config.meta.introduction);
	yield* repository.replaceConfigFx({
		config:
			introduction === config.meta.introduction
				? config
				: {
						...config,
						meta: {
							...config.meta,
							introduction,
						},
					},
		expectedRevision: project.revision,
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
});
