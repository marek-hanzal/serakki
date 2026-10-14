import { createTestEditorResourceReplacementFx } from "~test/support/fx/createTestEditorResourceReplacementFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { EditorProjectDirectoryHost } from "~/project-authoring/service/EditorProjectDirectoryHost";
import { createElectronEditorProjectDirectoryHostFx } from "~/project-authoring/fx/createElectronEditorProjectDirectoryHostFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { createElectronTickClockFx } from "~/game-tick/fx/createElectronTickClockFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect, Layer } from "effect";
import { EditorLayer } from "~/authoring-session/layer/EditorLayer";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { createInstalledGameFactoryFx } from "~/installed-game/fx/createInstalledGameFactoryFx";
import { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { createTestEditorBuildRepositoryFx } from "~test/support/fx/createTestEditorBuildRepositoryFx";
import { createTestProjectRepositoryFx } from "~test/support/fx/createTestProjectRepositoryFx";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestGameDirectoryStorageFx } from "~test/support/fx/createTestGameDirectoryStorageFx";
import { createTestGameSaveStorageFx } from "~test/support/fx/createTestGameSaveStorageFx";

import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createTestEditorProjectHostFx } from "~test/support/fx/createTestEditorProjectHostFx";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
import { createElectronEditorProjectTransferFx } from "~/project-authoring/fx/createElectronEditorProjectTransferFx";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";
import { createTestEditorProjectDirectoriesFx } from "~test/support/fx/createTestEditorProjectDirectoriesFx";
import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import { createTestEditorMcpFx } from "~test/support/fx/createTestEditorMcpFx";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { createTestEditorResourceFilesFx } from "~test/support/fx/createTestEditorResourceFilesFx";
import { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { createTestEditorResourceOptimizationFx } from "~test/support/fx/createTestEditorResourceOptimizationFx";
import { EditorBuildExport } from "~/editor-build/service/EditorBuildExport";
import { createElectronEditorBuildExportFx } from "~/editor-build/fx/createElectronEditorBuildExportFx";

import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";
import { createTestCheatAvailabilityPreferencesFx } from "~test/support/fx/createTestCheatAvailabilityPreferencesFx";
import { createTestAppearanceAccentPreferencesFx } from "~test/support/fx/createTestAppearanceAccentPreferencesFx";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createTestLastPlayedPackageFx } from "~test/support/fx/createTestLastPlayedPackageFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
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
		createTestEditorBuildRepositoryFx(() => readTestRendererApiFn().editor),
	),
	Layer.effect(
		ProjectRepository,
		createTestProjectRepositoryFx(() => readTestRendererApiFn().editor),
	),
	Layer.effect(
		EditorProjectHost,
		createTestEditorProjectHostFx(() => readTestRendererApiFn().editor),
	),
	Layer.effect(
		EditorProjectTransfer,
		createElectronEditorProjectTransferFx(() => readTestRendererApiFn().editor),
	),
	Layer.effect(
		EditorProjectDirectories,
		createTestEditorProjectDirectoriesFx(() => readTestRendererApiFn().editor),
	),
	Layer.effect(
		EditorMcp,
		createTestEditorMcpFx(() => readTestRendererApiFn().editorMcp),
	),
	Layer.effect(
		EditorResourceFiles,
		Effect.gen(function* () {
			const files = yield* createTestEditorResourceFilesFx(() => readTestRendererApiFn());
			const repository = yield* createTestProjectRepositoryFx(
				() => readTestRendererApiFn().editor,
			);
			const replacements = yield* createTestEditorResourceReplacementFx(
				(file) => readTestRendererApiFn().file.readPathFn(file),
				repository.replaceResourceFx,
			);
			return {
				...files,
				replaceResourceFx: replacements.replaceResourceFx,
			};
		}),
	),
	Layer.effect(
		EditorResourceOptimization,
		createTestEditorResourceOptimizationFx(() => readTestRendererApiFn().editor),
	),
	Layer.effect(
		EditorBuildExport,
		createElectronEditorBuildExportFx(() => readTestRendererApiFn().editor),
	),
);

const InstalledStorageLayer = Layer.mergeAll(
	Layer.effect(
		GameDirectoryStorage,
		createTestGameDirectoryStorageFx(() => readTestRendererApiFn().directory),
	),
	Layer.effect(
		GameSaveStorage,
		createTestGameSaveStorageFx(() => readTestRendererApiFn().save),
	),
);

const RendererPlatformCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(
		GameDirectorySelection,
		createElectronGameDirectorySelectionFx(() =>
			readTestRendererApiFn().directory.selectImportFileFn(),
		),
	),
	Layer.effect(
		DiagnosticsFiles,
		createElectronDiagnosticsFilesFx(() => readTestRendererApiFn().diagnostics),
	),
	Layer.effect(
		EditorProjectDirectoryHost,
		createElectronEditorProjectDirectoryHostFx(() => readTestRendererApiFn().editor),
	),
	Layer.effect(
		TickClockFx,
		createElectronTickClockFx(() => readTestRendererApiFn().lifecycle),
	),
	Layer.effect(
		ApplicationDiagnostics,
		createTestApplicationDiagnosticsFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.diagnostics,
		),
	),
	Layer.effect(
		LastPlayedPackage,
		createTestLastPlayedPackageFx(() => readTestRendererApiFn().launcher),
	),
	Layer.effect(
		GameIncidentStorage,
		createTestGameIncidentStorageFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.incident,
		),
	),
	Layer.effect(
		Clipboard,
		createElectronClipboardFx(() => readTestRendererApiFn().clipboard),
	),
	Layer.effect(
		CliInstallation,
		createElectronCliInstallationFx(() => readTestRendererApiFn().cli),
	),
	Layer.effect(
		ShellCompletionInstallation,
		createElectronShellCompletionInstallationFx(() => readTestRendererApiFn().cli.completion),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => readTestRendererApiFn().userData),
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
	Layer.effect(GameDirectoryCatalog, createGameDirectoryCatalogFx()),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => readTestRendererApiFn().lifecycle),
	),
).pipe(Layer.provideMerge(InstalledStorageLayer));

const PreferencesLayer = Layer.mergeAll(
	Layer.effect(
		SoundPreferences,
		createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
	),
	Layer.effect(
		CheatAvailabilityPreferences,
		createTestCheatAvailabilityPreferencesFx(() => readTestRendererApiFn().cheats),
	),
	Layer.effect(
		AppearanceAccentPreferences,
		createTestAppearanceAccentPreferencesFx(() => readTestRendererApiFn().appearance),
	),
	Layer.effect(
		WindowModePreferences,
		createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
	),
);

const EditorDesktopLayer = EditorCapabilitiesLayer.pipe(
	Layer.provideMerge(EditorLayer),
	Layer.provideMerge(RendererPlatformCapabilitiesLayer),
	Layer.provideMerge(
		Layer.effect(
			ProjectResourceUrls,
			createHttpProjectResourceUrlsFx({
				baseUrl: "http://localhost/api",
			}),
		),
	),
	Layer.provide(RendererAtomRegistryLayer),
);

/** Callback service composition for higher-level tests; HTTP and Electron host admission have separate owning suites. */
export const TestRendererLayer = Layer.mergeAll(
	RendererAtomRegistryLayer,
	RendererProcessCapabilitiesLayer,
	RendererPlatformCapabilitiesLayer,
	EditorDesktopLayer,
	PreferencesLayer,
	InstalledGameLayer,
);
