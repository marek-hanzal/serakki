import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";

/** Publishes canonical project/commit payloads at the project backend boundary. */
export const serializeProjectFn = <
	Projection extends ProjectPayloadSchema.Type | ProjectCommitPayloadSchema.Type,
>(
	project: Projection,
) => {
	const { config, ...metadata } = project;
	return {
		...metadata,
		config: serializeGameConfigFn(config),
	};
};
