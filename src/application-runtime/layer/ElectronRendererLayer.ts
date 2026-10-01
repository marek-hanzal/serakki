import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { createInstalledGameFactoryFx } from "~/installed-game/fx/createInstalledGameFactoryFx";
import { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { createElectronEditorBuildRepositoryFx } from "~/editor-build/fx/createElectronEditorBuildRepositoryFx";
import { createElectronProjectRepositoryFx } from "~/project-authoring/fx/createElectronProjectRepositoryFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { createElectronSerapackStorageFx } from "~/serapack-catalog/fx/createElectronSerapackStorageFx";
import { createElectronGameSaveStorageFx } from "~/game-persistence/fx/createElectronGameSaveStorageFx";

import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createElectronEditorProjectHostFx } from "~/project-authoring/fx/createElectronEditorProjectHostFx";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
import { createElectronEditorProjectTransferFx } from "~/project-authoring/fx/createElectronEditorProjectTransferFx";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";
import { createElectronEditorProjectDirectoriesFx } from "~/project-authoring/fx/createElectronEditorProjectDirectoriesFx";
import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import { createElectronEditorMcpFx } from "~/authoring-mcp/fx/createElectronEditorMcpFx";
import { createElectronEditorMcpBoardBridgeFx } from "~/authoring-mcp/fx/createElectronEditorMcpBoardBridgeFx";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { createElectronEditorResourceFilesFx } from "~/resource-authoring/fx/createElectronEditorResourceFilesFx";
import { EditorResourceSourcePath } from "~/resource-authoring/service/EditorResourceSourcePath";
import { createElectronEditorResourceSourcePathFx } from "~/resource-authoring/fx/createElectronEditorResourceSourcePathFx";
import { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { createElectronEditorResourceOptimizationFx } from "~/resource-authoring/fx/createElectronEditorResourceOptimizationFx";
import { EditorBuildExport } from "~/editor-build/service/EditorBuildExport";
import { createElectronEditorBuildExportFx } from "~/editor-build/fx/createElectronEditorBuildExportFx";

import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronSoundPreferencesFx } from "~/application-settings/fx/createElectronSoundPreferencesFx";
import { createElectronCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createElectronCheatAvailabilityPreferencesFx";
import { createElectronAppearanceAccentPreferencesFx } from "~/application-settings/fx/createElectronAppearanceAccentPreferencesFx";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";

import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import { createSerapackCatalogFx } from "~/serapack-catalog/fx/createSerapackCatalogFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createElectronApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createElectronApplicationDiagnosticsFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createElectronLastPlayedPackageFx } from "~/installed-game/fx/createElectronLastPlayedPackageFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createElectronGameIncidentStorageFx } from "~/installed-game/fx/createElectronGameIncidentStorageFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~/clipboard/fx/createElectronClipboardFx";
import { CliInstallation } from "~/cli-installation/service/CliInstallation";
import { createElectronCliInstallationFx } from "~/cli-installation/fx/createElectronCliInstallationFx";
import { ShellCompletionInstallation } from "~/cli-installation/service/ShellCompletionInstallation";
import { createElectronShellCompletionInstallationFx } from "~/cli-installation/fx/createElectronShellCompletionInstallationFx";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/application-data/fx/createElectronApplicationUserDataFx";

const RendererAtomRegistryLayer = Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry);

// Native groups are resolved at invocation: command Atom construction must not
// require a mounted preload bridge during SSR or renderer-module admission.
const EditorCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(
		EditorBuildRepository,
		createElectronEditorBuildRepositoryFx(() => window.serakki.editor),
	),
	Layer.effect(
		ProjectRepository,
		createElectronProjectRepositoryFx(() => window.serakki.editor),
	),
	Layer.effect(
		EditorProjectHost,
		createElectronEditorProjectHostFx(() => window.serakki.editor),
	),
	Layer.effect(
		EditorProjectTransfer,
		createElectronEditorProjectTransferFx(() => window.serakki.editor),
	),
	Layer.effect(
		EditorProjectDirectories,
		createElectronEditorProjectDirectoriesFx(() => window.serakki.editor),
	),
	Layer.effect(
		EditorMcp,
		createElectronEditorMcpFx(() => window.serakki.editorMcp),
	),
	Layer.effect(
		EditorResourceFiles,
		createElectronEditorResourceFilesFx(() => window.serakki),
	),
	Layer.effect(
		EditorResourceSourcePath,
		createElectronEditorResourceSourcePathFx(() => window.serakki.file),
	),
	Layer.effect(
		EditorResourceOptimization,
		createElectronEditorResourceOptimizationFx(() => window.serakki.editor),
	),
	Layer.effect(
		EditorBuildExport,
		createElectronEditorBuildExportFx(() => window.serakki.editor),
	),
).pipe(Layer.provideMerge(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)));

const InstalledStorageLayer = Layer.mergeAll(
	Layer.effect(
		SerapackStorage,
		createElectronSerapackStorageFx(() => window.serakki.serapack),
	),
	Layer.effect(
		GameSaveStorage,
		createElectronGameSaveStorageFx(() => window.serakki.save),
	),
);

const RendererPlatformCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(
		ApplicationDiagnostics,
		createElectronApplicationDiagnosticsFx(() =>
			typeof window === "undefined" ? undefined : window.serakki?.diagnostics,
		),
	),
	Layer.effect(
		LastPlayedPackage,
		createElectronLastPlayedPackageFx(() => window.serakki.launcher),
	),
	Layer.effect(
		GameIncidentStorage,
		createElectronGameIncidentStorageFx(() =>
			typeof window === "undefined" ? undefined : window.serakki?.incident,
		),
	),
	Layer.effect(
		Clipboard,
		createElectronClipboardFx(() => window.serakki.clipboard),
	),
	Layer.effect(
		CliInstallation,
		createElectronCliInstallationFx(() => window.serakki.cli),
	),
	Layer.effect(
		ShellCompletionInstallation,
		createElectronShellCompletionInstallationFx(() => window.serakki.cli.completion),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => window.serakki.userData),
	),
);

const InstalledGameFactoryLayer = Layer.effect(
	InstalledGameFactory,
	createInstalledGameFactoryFx((effect) => RendererRuntime.runSync(effect)),
).pipe(
	Layer.provideMerge(Layer.mergeAll(InstalledStorageLayer, RendererPlatformCapabilitiesLayer)),
);

const InstalledGameLayer = Layer.unwrap(
	Effect.gen(function* () {
		const factory = yield* InstalledGameFactory;
		const storage = yield* GameSaveStorage;
		const lastPlayedPackage = yield* LastPlayedPackage;
		return GameEngineResourceLayer({
			clearSaveFx: storage.clearFx,
			createResourceFx: Effect.fn("RendererRuntime.createResourceFx")((packageId: string) =>
				acquireGameEngineResourceFx({
					createGameFx: factory.createFx,
					rememberPackageFx: lastPlayedPackage.writeFx,
					packageId,
				}),
			),
		});
	}),
).pipe(Layer.provideMerge(InstalledGameFactoryLayer));

const RendererProcessCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(SerapackCatalog, createSerapackCatalogFx()),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => window.serakki.lifecycle),
	),
).pipe(Layer.provideMerge(InstalledStorageLayer));

const PreferencesLayer = Layer.mergeAll(
	Layer.effect(
		SoundPreferences,
		createElectronSoundPreferencesFx(() => window.serakki.sound),
	),
	Layer.effect(
		CheatAvailabilityPreferences,
		createElectronCheatAvailabilityPreferencesFx(() => window.serakki.cheats),
	),
	Layer.effect(
		AppearanceAccentPreferences,
		createElectronAppearanceAccentPreferencesFx(() => window.serakki.appearance),
	),
	Layer.effect(
		WindowModePreferences,
		createElectronWindowModePreferencesFx(() => window.serakki.window),
	),
);

const EditorUnsavedChangesLayer = Layer.effect(
	EditorUnsavedChanges,
	Effect.acquireRelease(
		createEditorUnsavedChangesOwnerFx().pipe(
			Effect.tap((owner) => Atom.set(EditorUnsavedChangesOwnerAtom, owner)),
		),
		() => Atom.set(EditorUnsavedChangesOwnerAtom, undefined),
	),
).pipe(Layer.provide(RendererAtomRegistryLayer));

const EditorBoardGameLayer = Layer.effect(
	EditorBoardGameResource,
	Effect.acquireRelease(
		Effect.gen(function* () {
			const owner = yield* createEditorBoardGameResourceFx();
			yield* Atom.set(EditorBoardGameResourceOwnerAtom, owner);
			const api = typeof window === "undefined" ? undefined : window.serakki?.editorMcp;
			const bridge =
				api?.onBoardCommandFn === undefined
					? undefined
					: yield* createElectronEditorMcpBoardBridgeFx({
							api,
							owner,
							runEffectFn: (effect, options) =>
								RendererRuntime.runPromise(effect, options),
						}).pipe(
							Effect.onError(() =>
								owner.shutdownFx.pipe(
									Effect.ensuring(
										Atom.set(EditorBoardGameResourceOwnerAtom, undefined),
									),
								),
							),
						);
			return {
				owner,
				bridge,
			};
		}),
		({ owner, bridge }) =>
			(bridge?.shutdownFx ?? Effect.void).pipe(
				Effect.andThen(owner.shutdownFx),
				Effect.ensuring(Atom.set(EditorBoardGameResourceOwnerAtom, undefined)),
			),
	).pipe(Effect.map(({ owner }) => owner)),
).pipe(
	Layer.provide(RendererAtomRegistryLayer),
	Layer.provideMerge(RendererPlatformCapabilitiesLayer),
);

/** Desktop service selection; importing this Layer never admits or acquires the renderer host. */
export const ElectronRendererLayer = Layer.mergeAll(
	RendererAtomRegistryLayer,
	RendererProcessCapabilitiesLayer,
	RendererPlatformCapabilitiesLayer,
	EditorCapabilitiesLayer,
	PreferencesLayer,
	EditorBoardGameLayer,
	EditorUnsavedChangesLayer,
	InstalledGameLayer,
);
