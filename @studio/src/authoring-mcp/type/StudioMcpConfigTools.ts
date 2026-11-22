import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { Effect } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

/** Exact open-project read, guarded write and response owners for saved-config tool registration. */
export interface StudioMcpConfigTools {
	readonly server: McpServer;
	readonly readProjectFx: () => Effect.Effect<
		ProjectPayloadSchema.Type & {
			readonly token: string;
		},
		unknown,
		ProjectRepository
	>;
	/** `writeFx` returns the receipt fields; the result is that receipt plus the accepted commit token as JSON. */
	readonly writeProjectFx: (
		token: string,
		writeFx: (
			project: ProjectPayloadSchema.Type,
			repository: ProjectRepository.Service,
		) => Effect.Effect<object, unknown, ProjectRepository>,
	) => Effect.Effect<CallToolResult, unknown, ProjectRepository>;
	readonly repository: ProjectRepository.Service;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly runToolFn: (
		effect: Effect.Effect<CallToolResult, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
}
