import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { Effect } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

/** Exact open-project read, guarded write and response owners for saved-config tool registration. */
export interface StudioMcpConfigTools {
	readonly server: McpServer;
	readonly readProjectFx: () => Effect.Effect<
		ProjectPayloadSchema.Type,
		unknown,
		ProjectRepository
	>;
	readonly repository: ProjectRepository.Service;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly runToolFn: (
		effect: Effect.Effect<string | CallToolResult, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
}
