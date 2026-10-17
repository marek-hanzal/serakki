import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { Effect, Layer, Option } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { EditorSessionLayer } from "~/authoring-session/layer/EditorLayer";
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
import { createRemoteGameIncidentStorageFx } from "~/installed-game/fx/createRemoteGameIncidentStorageFx";
import { createHttpGameIncidentStorageFx } from "~/installed-game/fx/createHttpGameIncidentStorageFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { createHttpAppearanceAccentPreferencesFx } from "~/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { EditorProjectHostError } from "~/project-authoring/error/EditorProjectHostError";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import { createRemotePreferencesFx } from "~/application-settings/fx/createRemotePreferencesFx";
import { createRemoteProjectRepositoryFx } from "~/project-authoring/fx/createRemoteProjectRepositoryFx";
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
					});
		const admissionLayer = Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx);
		const projectLayer = (
			fileSystem === undefined
				? Layer.mergeAll(
						Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
						Layer.effect(EditorProjectHost, createHttpEditorProjectHostFx),
						Layer.effect(
							ProjectResourceUrls,
							createHttpProjectResourceUrlsFx(connection),
						),
					)
				: Layer.unwrap(
						Effect.gen(function* () {
							const repository = yield* createRemoteProjectRepositoryFx(fileSystem);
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
								Layer.succeed(ProjectResourceUrls, urls),
								Layer.succeed(EditorProjectHost, {
									readServiceStatusFx: connection.readyFx.pipe(
										Effect.map(() => ({
											type: "ready" as const,
										})),
										Effect.mapError(
											(cause) =>
												new EditorProjectHostError({
													operation: "read-service-status",
													message:
														"Remote project storage is unavailable.",
													cause,
												}),
										),
									),
									refreshProjectFx: repository.refreshProjectFx,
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
				ApplicationDiagnostics,
				createHttpApplicationDiagnosticsFx(connection, fileSystem),
			),
			Layer.effect(
				GameIncidentStorage,
				fileSystem === undefined
					? createHttpGameIncidentStorageFx(connection)
					: createRemoteGameIncidentStorageFx({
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
		const editorLayer = Layer.mergeAll(
			events === undefined
				? Layer.empty
				: Layer.mergeAll(
						Layer.effect(
							EditorProjectDirectories,
							createHttpEditorProjectDirectoriesFx,
						),
						Layer.effect(EditorBuildRepository, createHttpEditorBuildRepositoryFx),
						Layer.effect(EditorResourceFiles, createHttpEditorResourceFilesFx),
						Layer.effect(
							EditorResourceOptimization,
							createHttpEditorResourceOptimizationFx(events),
						),
						Layer.effect(EditorMcp, createHttpEditorMcpFx(events)),
					),
		).pipe(Layer.provideMerge(EditorSessionLayer), Layer.provideMerge(dataLayer));
		const installedLayer = InstalledGameLayer((effect) => RendererRuntime.runSync(effect)).pipe(
			Layer.provideMerge(dataLayer),
		);
		const catalogLayer = Layer.effect(
			GameDirectoryCatalog,
			createGameDirectoryCatalogFx(),
		).pipe(Layer.provideMerge(dataLayer));
		return Layer.mergeAll(dataLayer, editorLayer, installedLayer, catalogLayer);
	}),
);
