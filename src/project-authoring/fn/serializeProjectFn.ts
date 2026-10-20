import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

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
