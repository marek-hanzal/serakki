import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { Project, ProjectCommit } from "~/project-authoring/type/Project";

/** Publishes canonical project/commit payloads at the native-to-renderer IPC boundary. */
export const serializeProjectFn = <Projection extends Project | ProjectCommit>(
	project: Projection,
) => ({
	...project,
	config: serializeGameConfigFn(project.config),
});
