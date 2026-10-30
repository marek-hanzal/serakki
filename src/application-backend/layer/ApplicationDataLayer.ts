import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { Context, Layer } from "effect";
import type { ApplicationBackend } from "~/application-backend/service/ApplicationBackend";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";

export const ApplicationDataLayer = (backend: ApplicationBackend) =>
	Layer.succeedContext(
		Context.make(GameBackend, backend.games).pipe(
			Context.add(GameSaveStorage, backend.saves),
			Context.add(ProjectDataBackend, backend.projectBackend),
			Context.add(AppearancePreferences, backend.appearancePreferences),
			Context.add(CheatAvailabilityPreferences, backend.cheatPreferences),
			Context.add(SimpleModePreferences, backend.simpleModePreferences),
			Context.add(GraphicsPreferences, backend.graphicsPreferences),
			Context.add(SoundPreferences, backend.soundPreferences),
			Context.add(GameLanguagePreferences, backend.gameLanguagePreferences),
			Context.add(GameOnboardingPreferences, backend.gameOnboardingPreferences),
			Context.add(CursorSizePreferences, backend.cursorSizePreferences),
			Context.add(LauncherPreferences, backend.launcherPreferences),
			Context.add(DiagnosticDelivery, {
				diagnostics: backend.diagnostics,
				writeIncidentFx: backend.writeIncidentFx,
			}),
		),
	);
