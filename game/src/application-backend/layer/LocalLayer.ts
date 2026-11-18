import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { Context, Layer } from "effect";
import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { StudioMcpBackend } from "~/authoring-mcp/service/StudioMcpBackend";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";

export const LocalLayer = (backend: LocalBackend) =>
	Layer.succeedContext(
		Context.make(LocalBackend, backend).pipe(
			Context.add(GameBackend, backend.games),
			Context.add(GameSaveStorage, backend.saves),
			Context.add(ProjectBackend, backend.projectBackend),
			Context.add(StudioMcpBackend, backend.mcpBackend),
			Context.add(AppearancePreferences, backend.preferences.appearancePreferences),
			Context.add(CheatAvailabilityPreferences, backend.preferences.cheatPreferences),
			Context.add(SimpleModePreferences, backend.preferences.simpleModePreferences),
			Context.add(GraphicsPreferences, backend.preferences.graphicsPreferences),
			Context.add(SoundPreferences, backend.preferences.soundPreferences),
			Context.add(GameLanguagePreferences, backend.preferences.gameLanguagePreferences),
			Context.add(GameOnboardingPreferences, backend.preferences.gameOnboardingPreferences),
			Context.add(CursorSizePreferences, backend.preferences.cursorSizePreferences),
			Context.add(LauncherPreferences, backend.preferences.launcherPreferences),
			Context.add(DiagnosticDelivery, backend.diagnosticDelivery),
		),
	);
