import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { Effect } from "effect";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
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
	readonly readNotesFx: () => Effect.Effect<
		{
			readonly project: ProjectPayloadSchema.Type;
			readonly notes: readonly NoteSchema.Type[];
			readonly token: string;
		},
		unknown,
		ProjectRepository
	>;
	readonly writeProjectFx: (
		token: string,
		writeFx: (
			project: ProjectPayloadSchema.Type,
			repository: ProjectRepository.Service,
		) => Effect.Effect<string | CallToolResult, unknown, ProjectRepository>,
	) => Effect.Effect<CallToolResult, unknown, ProjectRepository>;
	readonly repository: ProjectRepository.Service;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly runToolFn: (
		effect: Effect.Effect<string | CallToolResult, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
}
