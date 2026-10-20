import { type Effect } from "effect";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { GameBackend } from "~/game-catalog/service/GameBackend";
import type { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";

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
