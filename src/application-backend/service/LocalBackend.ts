import { Context, type Effect, type FileSystem, type Path } from "effect";
import { type ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { type StudioMcpBackend } from "~/authoring-mcp/service/StudioMcpBackend";
import { type BackendClients } from "~/application-backend/service/BackendClients";
import { type FilesystemGameDirectoryCatalog } from "~/game-catalog/service/FilesystemGameDirectoryCatalog";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import type { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import type { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import type { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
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
	readonly preferences: {
		readonly appearancePreferences: AppearancePreferences;
		readonly cheatPreferences: CheatAvailabilityPreferences;
		readonly simpleModePreferences: SimpleModePreferences;
		readonly graphicsPreferences: GraphicsPreferences;
		readonly soundPreferences: SoundPreferences;
		readonly gameLanguagePreferences: GameLanguagePreferences;
		readonly gameOnboardingPreferences: GameOnboardingPreferences;
		readonly cursorSizePreferences: CursorSizePreferences;
		readonly launcherPreferences: LauncherPreferences;
	};
}

export const LocalBackend = Context.Service<LocalBackend>("LocalBackend");
