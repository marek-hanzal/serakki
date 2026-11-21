import type { Effect } from "effect";
import type { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";

/** Host ports Electron main gives the Studio MCP owner and its listener routes. */
export interface StudioMcpHost extends StudioMcpProjectExecution {
	readonly writeMcpLogFx?: (
		record: createMcpDiagnosticHandlerFx.Record,
	) => Effect.Effect<void, unknown, never>;
	readonly studio: StudioProjectServiceOwnership;
	readonly notifyProjectChangedFn: (projectId: string) => void;
}
