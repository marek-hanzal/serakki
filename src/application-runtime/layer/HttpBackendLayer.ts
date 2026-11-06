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
import { Effect, Layer, Option } from "effect";
import { z } from "zod";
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
import { createBrowserStudioBuildRepositoryFx } from "~/studio-build/fx/createBrowserStudioBuildRepositoryFx";
import { StudioResourceFiles } from "~/resource-authoring/service/StudioResourceFiles";
import { createBrowserStudioResourceFilesFx } from "~/resource-authoring/fx/createBrowserStudioResourceFilesFx";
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
import { StudioProjectHostError } from "~/project-authoring/error/StudioProjectHostError";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import { createRemotePreferencesFx } from "~/application-settings/fx/createRemotePreferencesFx";
import { createRemoteProjectRepositoryFx } from "~/project-authoring/fx/createRemoteProjectRepositoryFx";
import { assertUnpublishedProjectIdFx } from "~/project-authoring/fx/assertUnpublishedProjectIdFx";
import { createMemoryProjectResourceUrlsFx } from "~/project-resource/fx/createMemoryProjectResourceUrlsFx";
import { AppearanceAccentError } from "~/application-settings/error/AppearanceAccentError";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";

/** Shared data capabilities serve both branches; local authoring integrations require the local event port. */
export const HttpBackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		const events = connection.localEvents;
		const fileSystem = Option.getOrUndefined(yield* Effect.serviceOption(RemoteFileSystem));
		const preferences =
			fileSystem === undefined
				? undefined
				: yield* createRemotePreferencesFx({
						fileSystem,
						readyFx: connection.readyFx,
					});
		const admissionLayer = Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx);
		const projectLayer = (
			fileSystem === undefined
				? Layer.mergeAll(
						Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
						Layer.effect(StudioProjectHost, createHttpStudioProjectHostFx),
						Layer.effect(
							ProjectResourceUrls,
							createHttpProjectResourceUrlsFx(connection),
						),
					)
				: Layer.unwrap(
						Effect.gen(function* () {
							const catalogUrls = z
								.array(z.url())
								.parse(
									JSON.parse(import.meta.env.VITE_SERAKKI_CATALOG_URLS ?? "[]"),
								);
							const repository = yield* createRemoteProjectRepositoryFx(
								fileSystem,
								(projectId) => assertUnpublishedProjectIdFx(projectId, catalogUrls),
							);
							yield* Effect.addFinalizer(() => repository.closeFx);
							const urls = yield* createMemoryProjectResourceUrlsFx({
								readResourcesFn: repository.readResourcesFn,
								createObjectUrlFn: (resource) =>
									URL.createObjectURL(
										new Blob([
											Uint8Array.from(resource.bytes),
										]),
									),
								revokeObjectUrlFn: (url) => URL.revokeObjectURL(url),
							});
							return Layer.mergeAll(
								Layer.succeed(ProjectRepository, repository),
								Layer.succeed(
									StudioBuildRepository,
									yield* createBrowserStudioBuildRepositoryFx({
										repository,
									}),
								),
								Layer.effect(
									StudioResourceFiles,
									createBrowserStudioResourceFilesFx(repository),
								),
								Layer.succeed(ProjectResourceUrls, urls),
								Layer.succeed(StudioProjectHost, {
									readServiceStatusFx: connection.readyFx.pipe(
										Effect.map(() => ({
											type: "ready" as const,
										})),
										Effect.mapError(
											(cause) =>
												new StudioProjectHostError({
													operation: "read-service-status",
													message:
														"Remote project storage is unavailable.",
													cause,
												}),
										),
									),
									refreshProjectFx: (projectId) =>
										repository.refreshProjectFx(projectId).pipe(
											Effect.map((project) => ({
												project,
											})),
										),
								}),
							);
						}),
					)
		).pipe(Layer.provideMerge(admissionLayer));
		// Native reads can allocate resource sessions; only stateless cloud Game reads may replay.
		const gameReadFetchFn =
			fileSystem === undefined
				? connection.fetchFn
				: yield* createRateLimitRetryFetchFx(connection.fetchFn);
		const dataLayer = Layer.mergeAll(
			Layer.effect(
				GraphicsPreferences,
				preferences === undefined
					? createHttpGraphicsPreferencesFx(connection)
					: Effect.succeed(preferences.graphicsPreferences),
			),
			Layer.effect(
				SimpleModePreferences,
				preferences === undefined
					? createHttpSimpleModePreferencesFx(connection)
					: Effect.succeed(preferences.simpleModePreferences),
			),
			Layer.effect(
				GameOnboardingPreferences,
				preferences === undefined
					? createHttpGameOnboardingPreferencesFx(connection)
					: Effect.succeed(preferences.gameOnboardingPreferences),
			),
			Layer.effect(
				CursorSizePreferences,
				preferences === undefined
					? createHttpCursorSizePreferencesFx(connection)
					: Effect.succeed(preferences.cursorSizePreferences),
			),
			Layer.effect(
				GameLanguagePreferences,
				preferences === undefined
					? createHttpGameLanguagePreferencesFx(connection)
					: Effect.succeed(preferences.gameLanguagePreferences),
			),
			Layer.effect(
				GameDirectoryStorage,
				createHttpGameDirectoryStorageFx(connection, gameReadFetchFn),
			),
			Layer.effect(
				GameSaveStorage,
				fileSystem === undefined
					? createHttpGameSaveStorageFx(connection)
					: createRemoteGameSaveStorageFx({
							fileSystem,
						}),
			),
			Layer.effect(
				LastPlayedPackage,
				preferences === undefined
					? createHttpLastPlayedPackageFx(connection)
					: Effect.succeed({
							readFx: preferences.launcherPreferences.readLastPackageIdFx.pipe(
								Effect.mapError(
									(cause) =>
										new LastPackageIdError({
											operation: "read",
											cause,
										}),
								),
							),
							writeFx: (packageId) =>
								preferences.launcherPreferences
									.writeLastPackageIdFx(packageId)
									.pipe(
										Effect.mapError(
											(cause) =>
												new LastPackageIdError({
													operation: "write",
													cause,
												}),
										),
									),
						}),
			),
			Layer.effect(
				SoundPreferences,
				preferences === undefined
					? createHttpSoundPreferencesFx(connection)
					: Effect.succeed(preferences.soundPreferences),
			),
			Layer.effect(
				CheatAvailabilityPreferences,
				preferences === undefined
					? createHttpCheatAvailabilityPreferencesFx(connection)
					: Effect.succeed({
							readFx: preferences.cheatPreferences.readFx,
							writeFx: preferences.cheatPreferences.writeFx,
						}),
			),
			Layer.effect(
				AppearanceAccentPreferences,
				preferences === undefined
					? createHttpAppearanceAccentPreferencesFx(connection)
					: Effect.succeed({
							readFx: preferences.appearancePreferences.readAccentFx.pipe(
								Effect.mapError(
									(cause) =>
										new AppearanceAccentError({
											operation: "read",
											cause,
										}),
								),
							),
						}),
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
