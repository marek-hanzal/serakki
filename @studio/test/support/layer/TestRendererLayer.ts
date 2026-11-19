import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { NoPlatformOverlayLayer } from "~/platform-overlay/layer/NoPlatformOverlayLayer";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { createTestStudioResourceReplacementFx } from "~test/support/fx/createTestStudioResourceReplacementFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { createElectronStudioProjectDirectoryHostFx } from "~studio/project-authoring/fx/createElectronStudioProjectDirectoryHostFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect, Fiber, Layer, type Scope } from "effect";
import { vi } from "vitest";
import type { createGameWorkerClientFx as GameWorkerClientFactory } from "~/game-worker/fx/createGameWorkerClientFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { StudioLayer } from "~studio/authoring-session/layer/StudioLayer";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { createTestStudioBuildRepositoryFx } from "~test/support/fx/createTestStudioBuildRepositoryFx";
import { createTestProjectRepositoryFx } from "~test/support/fx/createTestProjectRepositoryFx";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestGameDirectoryStorageFx } from "~test/support/fx/createTestGameDirectoryStorageFx";
import { createTestGameSaveStorageFx } from "~test/support/fx/createTestGameSaveStorageFx";

import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";
import { createElectronStudioProjectTransferFx } from "~studio/project-authoring/fx/createElectronStudioProjectTransferFx";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";
import { createTestStudioProjectDirectoriesFx } from "~test/support/fx/createTestStudioProjectDirectoriesFx";
import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { createTestStudioMcpFx } from "~test/support/fx/createTestStudioMcpFx";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { createTestStudioResourceFilesFx } from "~test/support/fx/createTestStudioResourceFilesFx";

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
import { CliInstallation } from "~studio/cli-installation/service/CliInstallation";
import { createElectronCliInstallationFx } from "~studio/cli-installation/fx/createElectronCliInstallationFx";
import { ShellCompletionInstallation } from "~studio/cli-installation/service/ShellCompletionInstallation";
import { createElectronShellCompletionInstallationFx } from "~studio/cli-installation/fx/createElectronShellCompletionInstallationFx";
import { ApplicationUserData } from "~studio/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~studio/application-data/fx/createElectronApplicationUserDataFx";

// Refresh acquires a real Board session. Use the test host's scoped MessageChannel
// through the same Worker constructor as the application.
vi.mock("~/game-worker/fx/createGameWorkerClientFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/game-worker/fx/createGameWorkerClientFx")>();
	const defaultWorker = globalThis.Worker;
	return {
		createGameWorkerClientFx: (props: GameWorkerClientFactory.Props) =>
			Effect.gen(function* () {
				const clientFx = original.createGameWorkerClientFx(props);
				if (globalThis.Worker !== defaultWorker) return yield* clientFx;
				const transport = yield* createGameWorkerTransportFixtureFx();
				const context = yield* Effect.context<Scope.Scope>();
				return yield* Effect.uninterruptibleMask((restore) =>
					Effect.suspend(() => {
						const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
						Object.defineProperty(globalThis, "Worker", {
							configurable: true,
							value: transport.Worker,
							writable: true,
						});
						try {
							// The client constructs its Worker before suspending for session.open.
							const opening = Effect.runForkWith(context)(restore(clientFx));
							return restore(Fiber.join(opening)).pipe(
								Effect.onInterrupt(() => Fiber.interrupt(opening)),
							);
						} finally {
							if (previous === undefined)
								Reflect.deleteProperty(globalThis, "Worker");
							else Object.defineProperty(globalThis, "Worker", previous);
						}
					}),
				);
			}),
	};
});

const RendererAtomRegistryLayer = Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry);

// Native groups are resolved at invocation: command Atom construction must not
// require a mounted preload bridge during SSR or renderer-module admission.
const StudioCapabilitiesLayer = Layer.mergeAll(
	NoPlatformOverlayLayer,
	Layer.effect(
		StudioBuildRepository,
		createTestStudioBuildRepositoryFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		ProjectRepository,
		createTestProjectRepositoryFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioProjectHost,
		createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioProjectTransfer,
		createElectronStudioProjectTransferFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioProjectDirectories,
		createTestStudioProjectDirectoriesFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioMcp,
		createTestStudioMcpFx(() => readTestRendererApiFn().studioMcp),
	),
	Layer.effect(
		StudioResourceFiles,
		Effect.gen(function* () {
			const repository = yield* createTestProjectRepositoryFx(
				() => readTestRendererApiFn().studio,
			);
			const replacements = yield* createTestStudioResourceReplacementFx(
				(file) => readTestRendererApiFn().file.readPathFn(file),
				repository.replaceResourceFx,
			);
			return yield* createTestStudioResourceFilesFx(
				() => readTestRendererApiFn(),
				replacements.replaceResourceFx,
			);
		}),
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
		StudioProjectDirectoryHost,
		createElectronStudioProjectDirectoryHostFx(() => readTestRendererApiFn().studio),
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

const GamePreferencesLayer = Layer.unwrap(
	createPreferencesFx({
		readFx: Effect.succeed(null),
		writeFx: () => Effect.void,
	}).pipe(
		Effect.map((preferences) =>
			Layer.mergeAll(
				Layer.succeed(SimpleModePreferences, preferences.simpleModePreferences),
				Layer.succeed(GameOnboardingPreferences, preferences.gameOnboardingPreferences),
				Layer.succeed(GraphicsPreferences, preferences.graphicsPreferences),
			),
		),
	),
);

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

const InstalledRendererGameLayer = InstalledGameLayer((effect) =>
	RendererRuntime.runSync(effect),
).pipe(
	Layer.provideMerge(
		Layer.mergeAll(
			PreferencesLayer,
			RendererAtomRegistryLayer,
			InstalledStorageLayer,
			RendererPlatformCapabilitiesLayer,
			GamePreferencesLayer,
			RendererProcessCapabilitiesLayer,
		),
	),
);

const StudioDesktopLayer = StudioCapabilitiesLayer.pipe(
	Layer.provideMerge(StudioLayer),
	Layer.provideMerge(RendererProcessCapabilitiesLayer),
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
	StudioDesktopLayer,
	PreferencesLayer,
	InstalledRendererGameLayer,
).pipe(Layer.provideMerge(TestEngineImageLayer));
