import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";

export type ApplicationServices =
	| GameBackend
	| GameSaveStorage
	| ProjectDataBackend
	| AppearancePreferences
	| CheatAvailabilityPreferences
	| SimpleModePreferences
	| GraphicsPreferences
	| SoundPreferences
	| GameLanguagePreferences
	| GameOnboardingPreferences
	| CursorSizePreferences
	| LauncherPreferences
	| DiagnosticDelivery;
