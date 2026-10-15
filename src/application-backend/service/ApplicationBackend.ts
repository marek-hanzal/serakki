import { Context, type Effect, type FileSystem, type Path } from "effect";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { GameBackend } from "~/game-catalog/service/GameBackend";
import type { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import type { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import type { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import type { BackendClient, BackendClients } from "./BackendClients";
import type { FilesystemGameDirectoryCatalog } from "~/game-catalog/filesystem/fx/createFilesystemGameDirectoryCatalogFx";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";

/** Server data capabilities; no browser runtime or current account is retained here. */
export interface ApplicationBackend {
	readonly games: GameBackend;
	readonly saves: GameSaveStorage;
	readonly projectBackend: ProjectDataBackend;
	readonly editorProjects: EditorProjectServiceOwnership;
	readonly appearancePreferences: AppearancePreferences;
	readonly cheatPreferences: CheatAvailabilityPreferences;
	readonly soundPreferences: SoundPreferences;
	readonly launcherPreferences: LauncherPreferences;
	readonly diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx">;
	readonly writeIncidentFx: (
		incident: GameIncidentWriteSchema.Type,
	) => Effect.Effect<void, unknown>;
}

/** Native capabilities exist only in the process installed by Electron main. */
export interface LocalBackend {
	readonly clients: BackendClients;
	readonly games: FilesystemGameDirectoryCatalog;
	readonly projectBackend: ProjectBackend;
	readonly mcpBackend: EditorMcpBackend;
	readonly mcpFetchFn: (request: Request) => Response | Promise<Response>;
	readonly releaseClientFn: (clientId: string) => Promise<void>;
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
		options?: Effect.RunOptions,
	) => Promise<A>;
	readonly backend: ApplicationBackend;
}
export const LocalBackend = Context.Service<LocalBackend>("LocalBackend");

/** Request identity is provided per execution, never installed as process state. */
export interface BackendRequest {
	readonly request: Request;
	readonly clientId: string;
	readonly clientGeneration: string | undefined;
	readonly client: BackendClient | undefined;
	readonly user: AuthenticatedUserSchema.Type | undefined;
	readonly isClientActiveFn: () => boolean;
}
export const BackendRequest = Context.Service<BackendRequest>("BackendRequest");
