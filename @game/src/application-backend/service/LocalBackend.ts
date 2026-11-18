import { Context, type Effect, type FileSystem, type Path } from "effect";
import { type ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { type StudioMcpBackend } from "~/authoring-mcp/service/StudioMcpBackend";
import { type BackendClients } from "~/application-backend/service/BackendClients";
import { type FilesystemGameDirectoryCatalog } from "~/game-catalog/service/FilesystemGameDirectoryCatalog";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";
import type { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";

/** Native capabilities exist only in the process installed by Electron main. */
export interface LocalBackend {
	readonly clients: BackendClients;
	readonly games: FilesystemGameDirectoryCatalog;
	readonly projectBackend: ProjectBackend;
	readonly mcpBackend: StudioMcpBackend;
	readonly mcpFetchFn: (request: Request) => Response | Promise<Response>;
	readonly releaseClientFn: (clientId: string) => Promise<void>;
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
		options?: Effect.RunOptions,
	) => Promise<A>;
	readonly saves: GameSaveStorage;
	readonly diagnosticDelivery: DiagnosticDelivery;
	readonly preferences: createPreferencesFx.Output;
}

export const LocalBackend = Context.Service<LocalBackend>("LocalBackend");
