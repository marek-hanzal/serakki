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

export type ApplicationServices =
	| GameBackend
	| GameSaveStorage
	| ProjectDataBackend
	| AppearancePreferences
	| CheatAvailabilityPreferences
	| SoundPreferences
	| LauncherPreferences
	| DiagnosticDelivery;

export const ApplicationDataLayer = (backend: ApplicationBackend) =>
	Layer.succeedContext(
		Context.make(GameBackend, backend.games).pipe(
			Context.add(GameSaveStorage, backend.saves),
			Context.add(ProjectDataBackend, backend.projectBackend),
			Context.add(AppearancePreferences, backend.appearancePreferences),
			Context.add(CheatAvailabilityPreferences, backend.cheatPreferences),
			Context.add(SoundPreferences, backend.soundPreferences),
			Context.add(LauncherPreferences, backend.launcherPreferences),
			Context.add(DiagnosticDelivery, {
				diagnostics: backend.diagnostics,
				writeIncidentFx: backend.writeIncidentFx,
			}),
		),
	);
