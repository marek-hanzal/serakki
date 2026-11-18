import { GameWorkerPerformancePort } from "~/game-performance/context/GameWorkerPerformancePort";
import { GameWorkerTransportFx } from "~/game-worker/context/GameWorkerTransportFx";
import { createElectronGameWorkerTransportFx } from "~/game-worker/fx/createElectronGameWorkerTransportFx";
import { GameWorkerPerformancePortMessage } from "~/game-performance/constant/GameWorkerPerformancePortMessage";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { createElectronPlatformOverlayFx } from "~/platform-overlay/fx/createElectronPlatformOverlayFx";
import { Effect, Layer } from "effect";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { HttpBackendLayer } from "~/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~/clipboard/fx/createElectronClipboardFx";
import { CliInstallation } from "~/cli-installation/service/CliInstallation";
import { createElectronCliInstallationFx } from "~/cli-installation/fx/createElectronCliInstallationFx";
import { ShellCompletionInstallation } from "~/cli-installation/service/ShellCompletionInstallation";
import { createElectronShellCompletionInstallationFx } from "~/cli-installation/fx/createElectronShellCompletionInstallationFx";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/application-data/fx/createElectronApplicationUserDataFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { StudioProjectTransfer } from "~/project-authoring/service/StudioProjectTransfer";
import { createElectronStudioProjectTransferFx } from "~/project-authoring/fx/createElectronStudioProjectTransferFx";
import { StudioProjectDirectoryHost } from "~/project-authoring/service/StudioProjectDirectoryHost";
import { createElectronStudioProjectDirectoryHostFx } from "~/project-authoring/fx/createElectronStudioProjectDirectoryHostFx";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createHttpGameIncidentStorageFx } from "~/installed-game/fx/createHttpGameIncidentStorageFx";
import { PlatformIdentity } from "~/platform-identity/service/PlatformIdentity";
import { createElectronPlatformIdentityFx } from "~/platform-identity/fx/createElectronPlatformIdentityFx";
import { PackageAudio } from "~/game-audio/service/PackageAudio";
import { createPackageAudioFx } from "~/game-audio/fx/createPackageAudioFx";
import { BrowserWasmEngineLayer } from "~/engine-worker/layer/BrowserWasmEngineLayer";

const DesktopDiagnosticsLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		return Layer.mergeAll(
			Layer.effect(ApplicationDiagnostics, createHttpApplicationDiagnosticsFx(connection)),
			Layer.effect(GameIncidentStorage, createHttpGameIncidentStorageFx(connection)),
		);
	}),
);

// Every native getter runs after host acquisition, never while modules or command Atoms load.
const NativeHostLayer = Layer.mergeAll(
	BrowserWasmEngineLayer,
	Layer.succeed(GameWorkerTransportFx, createElectronGameWorkerTransportFx),
	Layer.succeed(GameWorkerPerformancePort, (worker) =>
		Effect.sync(() => {
			let channel: MessageChannel | undefined;
			try {
				channel = new MessageChannel();
				window.postMessage(
					SerakkiElectronApi.channels.enginePerformanceConnect,
					window.location.origin,
					[
						channel.port2,
					],
				);
				worker.postMessageFn(GameWorkerPerformancePortMessage, [
					channel.port1,
				]);
			} catch {
				channel?.port1.close();
				channel?.port2.close();
			}
		}),
	),
	Layer.effect(
		DeveloperMode,
		Effect.promise(() => window.serakki.development.readFn()),
	),
	Layer.effect(
		PlatformOverlay,
		createElectronPlatformOverlayFx(() => window.serakki.overlay),
	),
	Layer.effect(
		PlatformIdentity,
		createElectronPlatformIdentityFx(() => window.serakki.platform),
	),
	Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => window.serakki.lifecycle),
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
	Layer.effect(
		WindowModePreferences,
		createElectronWindowModePreferencesFx(() => window.serakki.window),
	),
	Layer.effect(
		StudioProjectTransfer,
		createElectronStudioProjectTransferFx(() => window.serakki.studio),
	),
	Layer.effect(
		StudioProjectDirectoryHost,
		createElectronStudioProjectDirectoryHostFx(() => window.serakki.studio),
	),
	Layer.effect(
		GameDirectorySelection,
		createElectronGameDirectorySelectionFx(() => window.serakki.directory.selectImportFileFn()),
	),
	Layer.effect(
		DiagnosticsFiles,
		createElectronDiagnosticsFilesFx(() => window.serakki.diagnostics),
	),
);
/** Electron contributes OS capabilities; all client data operations use the shared HTTP Layer. */
export const ElectronRendererLayer = Layer.effect(PackageAudio, createPackageAudioFx()).pipe(
	Layer.provideMerge(
		HttpBackendLayer.pipe(
			Layer.provideMerge(DesktopDiagnosticsLayer),
			Layer.provideMerge(
				Layer.effect(
					BackendConnection,
					createBackendConnectionFx({
						baseUrl: "/api",
						bindClientFn: (clientId) => window.serakki.backend.bindClientFn(clientId),
					}).pipe(Effect.orDie),
				),
			),
			Layer.provideMerge(NativeHostLayer),
		),
	),
);
