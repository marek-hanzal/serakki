import { Effect, Layer } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { EditorLayer } from "~/authoring-session/layer/EditorLayer";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createHttpProjectRepositoryFx } from "~/project-authoring/fx/createHttpProjectRepositoryFx";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createHttpEditorProjectHostFx } from "~/project-authoring/fx/createHttpEditorProjectHostFx";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";
import { createHttpEditorProjectDirectoriesFx } from "~/project-authoring/fx/createHttpEditorProjectDirectoriesFx";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { createHttpEditorBuildRepositoryFx } from "~/editor-build/fx/createHttpEditorBuildRepositoryFx";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { createHttpEditorResourceFilesFx } from "~/resource-authoring/fx/createHttpEditorResourceFilesFx";
import { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { createHttpEditorResourceOptimizationFx } from "~/resource-authoring/fx/createHttpEditorResourceOptimizationFx";
import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import { createHttpEditorMcpFx } from "~/authoring-mcp/fx/createHttpEditorMcpFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createHttpGameIncidentStorageFx } from "~/installed-game/fx/createHttpGameIncidentStorageFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { createHttpAppearanceAccentPreferencesFx } from "~/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";
import { createInstalledGameFactoryFx } from "~/installed-game/fx/createInstalledGameFactoryFx";
import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/** Desktop and browser share finite HTTP data capabilities; only a local event port enables desktop integrations. */
export const HttpBackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		const events = connection.localEvents;
		const dataLayer = Layer.mergeAll(
			Layer.effect(GameDirectoryStorage, createHttpGameDirectoryStorageFx(connection)),
			Layer.effect(GameSaveStorage, createHttpGameSaveStorageFx(connection)),
			Layer.effect(ApplicationDiagnostics, createHttpApplicationDiagnosticsFx(connection)),
			Layer.effect(GameIncidentStorage, createHttpGameIncidentStorageFx(connection)),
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
			Layer.effect(ProjectResourceUrls, createHttpProjectResourceUrlsFx(connection)),
		);
		const editorLayer = Layer.mergeAll(
			Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
			Layer.effect(EditorProjectHost, createHttpEditorProjectHostFx),
			Layer.effect(EditorProjectDirectories, createHttpEditorProjectDirectoriesFx),
			Layer.effect(EditorBuildRepository, createHttpEditorBuildRepositoryFx),
			Layer.effect(EditorResourceFiles, createHttpEditorResourceFilesFx),
			events === undefined
				? Layer.empty
				: Layer.mergeAll(
						Layer.effect(
							EditorResourceOptimization,
							createHttpEditorResourceOptimizationFx(events),
						),
						Layer.effect(EditorMcp, createHttpEditorMcpFx(events)),
					),
		).pipe(Layer.provideMerge(EditorLayer), Layer.provideMerge(dataLayer));
		const installedFactoryLayer = Layer.effect(
			InstalledGameFactory,
			createInstalledGameFactoryFx((effect) => RendererRuntime.runSync(effect)),
		).pipe(Layer.provideMerge(dataLayer));
		const installedLayer = Layer.unwrap(
			Effect.gen(function* () {
				const factory = yield* InstalledGameFactory;
				const storage = yield* GameSaveStorage;
				const lastPlayed = yield* LastPlayedPackage;
				return GameEngineResourceLayer({
					clearSaveFx: storage.clearFx,
					createResourceFx: Effect.fn("HttpBackendLayer.createResourceFx")(
						(packageId: string) =>
							acquireGameEngineResourceFx({
								createGameFx: factory.createFx,
								rememberPackageFx: lastPlayed.writeFx,
								packageId,
							}),
					),
				});
			}),
		).pipe(Layer.provideMerge(installedFactoryLayer));
		const catalogLayer = Layer.effect(
			GameDirectoryCatalog,
			createGameDirectoryCatalogFx(),
		).pipe(Layer.provideMerge(dataLayer));
		return Layer.mergeAll(dataLayer, editorLayer, installedLayer, catalogLayer);
	}),
);
