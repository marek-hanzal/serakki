import type { Effect } from "effect";

import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { ProjectRefreshResultSchema } from "~/authoring-mcp/schema/ProjectRefreshResultSchema";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";

/** Host execution on the open Editor project; absence of Refresh means it is unavailable. */
export interface EditorMcpProjectExecution {
	readonly boardCommandFx: (
		projectId: string,
		commands: BoardCommandSchema.Type["commands"],
	) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
	readonly refreshProjectFx?: (
		projectId: string,
	) => Effect.Effect<ProjectRefreshResultSchema.Type, unknown, never>;
}
