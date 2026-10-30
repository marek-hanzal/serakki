import type { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import type { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import type { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import type { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import type { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { type Effect } from "effect";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { GameBackend } from "~/game-catalog/service/GameBackend";
import type { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import type { StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";

/** Server data capabilities; no browser runtime or current account is retained here. */
export interface ApplicationBackend {
	readonly games: GameBackend;
	readonly saves: GameSaveStorage;
	readonly projectBackend: ProjectDataBackend;
	readonly studioProjects: StudioProjectServiceOwnership;
	readonly appearancePreferences: AppearancePreferences;
	readonly cheatPreferences: CheatAvailabilityPreferences;
	readonly simpleModePreferences: SimpleModePreferences;
	readonly graphicsPreferences: GraphicsPreferences;
	readonly soundPreferences: SoundPreferences;
	readonly gameLanguagePreferences: GameLanguagePreferences;
	readonly gameOnboardingPreferences: GameOnboardingPreferences;
	readonly cursorSizePreferences: CursorSizePreferences;
	readonly launcherPreferences: LauncherPreferences;
	readonly diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx">;
	readonly writeIncidentFx: (
		incident: GameIncidentWriteSchema.Type,
	) => Effect.Effect<void, unknown>;
}
