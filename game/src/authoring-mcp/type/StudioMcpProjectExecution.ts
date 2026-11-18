import type { Effect } from "effect";

import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { ProjectRefreshResultSchema } from "~/authoring-mcp/schema/ProjectRefreshResultSchema";
import type { BoardCommandBatchResultSchema } from "~/studio-board/schema/BoardCommandBatchResultSchema";

/** Host execution on the open Studio project; absence of Refresh means it is unavailable. */
export interface StudioMcpProjectExecution {
	readonly boardCommandFx: (
		projectId: string,
		commands: BoardCommandSchema.Type["commands"],
	) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
	readonly refreshProjectFx?: (
		projectId: string,
	) => Effect.Effect<ProjectRefreshResultSchema.Type, unknown, never>;
}
