import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { createHttpGraphicsPreferencesFx } from "~/application-settings/fx/createHttpGraphicsPreferencesFx";
import { createHttpSimpleModePreferencesFx } from "~/application-settings/fx/createHttpSimpleModePreferencesFx";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createHttpGameOnboardingPreferencesFx } from "~/game-onboarding/fx/createHttpGameOnboardingPreferencesFx";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { createHttpCursorSizePreferencesFx } from "~/application-settings/fx/createHttpCursorSizePreferencesFx";
import { createHttpGameLanguagePreferencesFx } from "~/game-language/fx/createHttpGameLanguagePreferencesFx";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { Effect, Layer } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { StudioSessionLayer } from "~/authoring-session/layer/StudioSessionLayer";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createHttpProjectRepositoryFx } from "~/project-authoring/fx/createHttpProjectRepositoryFx";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
import { createHttpStudioProjectHostFx } from "~/project-authoring/fx/createHttpStudioProjectHostFx";
import { StudioProjectDirectories } from "~/project-authoring/service/StudioProjectDirectories";
import { createHttpStudioProjectDirectoriesFx } from "~/project-authoring/fx/createHttpStudioProjectDirectoriesFx";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { createHttpStudioBuildRepositoryFx } from "~/studio-build/fx/createHttpStudioBuildRepositoryFx";
import { StudioResourceFiles } from "~/resource-authoring/service/StudioResourceFiles";
import { createHttpStudioResourceFilesFx } from "~/resource-authoring/fx/createHttpStudioResourceFilesFx";
import { StudioMcp } from "~/authoring-mcp/service/StudioMcp";
import { createHttpStudioMcpFx } from "~/authoring-mcp/fx/createHttpStudioMcpFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { createHttpAppearanceAccentPreferencesFx } from "~/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/** Native renderer data uses the admitted local HTTP connection. */
export const HttpBackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		const events = connection.localEvents;
		const projectLayer = Layer.mergeAll(
			Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
			Layer.effect(StudioProjectHost, createHttpStudioProjectHostFx),
			Layer.effect(ProjectResourceUrls, createHttpProjectResourceUrlsFx(connection)),
		).pipe(
			Layer.provideMerge(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)),
		);
		const dataLayer = Layer.mergeAll(
			Layer.effect(GraphicsPreferences, createHttpGraphicsPreferencesFx(connection)),
			Layer.effect(SimpleModePreferences, createHttpSimpleModePreferencesFx(connection)),
			Layer.effect(
				GameOnboardingPreferences,
				createHttpGameOnboardingPreferencesFx(connection),
			),
			Layer.effect(CursorSizePreferences, createHttpCursorSizePreferencesFx(connection)),
			Layer.effect(GameLanguagePreferences, createHttpGameLanguagePreferencesFx(connection)),
			Layer.effect(GameDirectoryStorage, createHttpGameDirectoryStorageFx(connection)),
			Layer.effect(GameSaveStorage, createHttpGameSaveStorageFx(connection)),
			Layer.effect(LastPlayedPackage, createHttpLastPlayedPackageFx(connection)),
			Layer.effect(SoundPreferences, createHttpSoundPreferencesFx(connection)),
			Layer.effect(
				CheatAvailabilityPreferences,
				createHttpCheatAvailabilityPreferencesFx(connection),
			),
			Layer.effect(
				AppearanceAccentPreferences,
				createHttpAppearanceAccentPreferencesFx(connection),
			),
			projectLayer,
		);
		const studioLayer = Layer.mergeAll(
			events === undefined
				? Layer.empty
				: Layer.mergeAll(
						Layer.effect(
							StudioProjectDirectories,
							createHttpStudioProjectDirectoriesFx,
						),
						Layer.effect(StudioBuildRepository, createHttpStudioBuildRepositoryFx),
						Layer.effect(StudioResourceFiles, createHttpStudioResourceFilesFx),
						Layer.effect(StudioMcp, createHttpStudioMcpFx(events)),
					),
		).pipe(Layer.provideMerge(StudioSessionLayer), Layer.provideMerge(dataLayer));
		const installedLayer = InstalledGameLayer((effect) => RendererRuntime.runSync(effect)).pipe(
			Layer.provideMerge(dataLayer),
		);
		const catalogLayer = Layer.effect(
			GameDirectoryCatalog,
			createGameDirectoryCatalogFx(),
		).pipe(Layer.provideMerge(dataLayer));
		return Layer.mergeAll(dataLayer, studioLayer, installedLayer, catalogLayer);
	}),
);
