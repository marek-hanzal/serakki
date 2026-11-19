import { Context, type Effect, type FileSystem, type Path } from "effect";
import type { StudioDiagnosticLog } from "~studio/application-diagnostics/service/StudioDiagnosticLog";
import { type BackendClients } from "~studio/application-backend/service/BackendClients";
import type { createPreferencesFx } from "~studio/application-settings/fx/createPreferencesFx";
import { type StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { type ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import type { createStudioCommandBridgeFx } from "~studio/studio-command/fx/createStudioCommandBridgeFx";

/** Native capabilities exist only in the process installed by Electron main. */
export interface LocalBackend {
	readonly clients: BackendClients;
	readonly projectBackend: ProjectBackend;
	readonly mcpBackend: StudioMcpBackend;
	readonly commandBridge: createStudioCommandBridgeFx.Output;
	readonly mcpFetchFn: (request: Request) => Response | Promise<Response>;
	readonly releaseClientFn: (clientId: string) => Promise<void>;
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
		options?: Effect.RunOptions,
	) => Promise<A>;
	readonly diagnostics: Pick<StudioDiagnosticLog, "writeFx" | "writeApplicationFx">;
	readonly preferences: createPreferencesFx.Output;
}

export const LocalBackend = Context.Service<LocalBackend>("studio/LocalBackend");
