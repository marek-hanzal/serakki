import { GameWorkerPerformancePort } from "~/game-performance/context/GameWorkerPerformancePort";
import { GameWorkerTransportFx } from "~/game-worker/context/GameWorkerTransportFx";
import { createElectronGameWorkerTransportFx } from "~/game-worker/fx/createElectronGameWorkerTransportFx";
import { GameWorkerPerformancePortMessage } from "~/game-performance/constant/GameWorkerPerformancePortMessage";
import { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { Effect, Layer } from "effect";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { HttpBackendLayer } from "~studio/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { createBackendConnectionFx } from "~studio/backend-connection/fx/createBackendConnectionFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { Clipboard } from "~studio/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~studio/clipboard/fx/createElectronClipboardFx";
import { CliInstallation } from "~studio/cli-installation/service/CliInstallation";
import { createElectronCliInstallationFx } from "~studio/cli-installation/fx/createElectronCliInstallationFx";
import { ShellCompletionInstallation } from "~studio/cli-installation/service/ShellCompletionInstallation";
import { createElectronShellCompletionInstallationFx } from "~studio/cli-installation/fx/createElectronShellCompletionInstallationFx";
import { ApplicationUserData } from "~studio/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~studio/application-data/fx/createElectronApplicationUserDataFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";
import { createElectronStudioProjectTransferFx } from "~studio/project-authoring/fx/createElectronStudioProjectTransferFx";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { createElectronStudioProjectDirectoryHostFx } from "~studio/project-authoring/fx/createElectronStudioProjectDirectoryHostFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createHttpApplicationDiagnosticsFx } from "~studio/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";

const DesktopDiagnosticsLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		return Layer.mergeAll(
			Layer.effect(ApplicationDiagnostics, createHttpApplicationDiagnosticsFx(connection)),
		);
	}),
);

// Every native getter runs after host acquisition, never while modules or command Atoms load.
const NativeHostLayer = Layer.mergeAll(
	Layer.succeed(
		GameWorkerTransportFx,
		createElectronGameWorkerTransportFx((id) => window.serakkiStudio.engine.closeFn(id)),
	),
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
		Effect.promise(() => window.serakkiStudio.development.readFn()),
	),
	Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => window.serakkiStudio.lifecycle),
	),
	Layer.effect(
		Clipboard,
		createElectronClipboardFx(() => window.serakkiStudio.clipboard),
	),
	Layer.effect(
		CliInstallation,
		createElectronCliInstallationFx(() => window.serakkiStudio.cli),
	),
	Layer.effect(
		ShellCompletionInstallation,
		createElectronShellCompletionInstallationFx(() => window.serakkiStudio.cli.completion),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => window.serakkiStudio.userData),
	),
	Layer.effect(
		WindowModePreferences,
		createElectronWindowModePreferencesFx(() => window.serakkiStudio.window),
	),
	Layer.effect(
		StudioProjectTransfer,
		createElectronStudioProjectTransferFx(() => window.serakkiStudio.studio),
	),
	Layer.effect(
		StudioProjectDirectoryHost,
		createElectronStudioProjectDirectoryHostFx(() => window.serakkiStudio.studio),
	),
	Layer.effect(
		DiagnosticsFiles,
		createElectronDiagnosticsFilesFx(() => window.serakkiStudio.diagnostics),
	),
);
/** Electron contributes OS capabilities; all client data operations use the shared HTTP Layer. */
export const ElectronRendererLayer = HttpBackendLayer.pipe(
	Layer.provideMerge(DesktopDiagnosticsLayer),
	Layer.provideMerge(
		Layer.effect(
			BackendConnection,
			createBackendConnectionFx({
				baseUrl: "/api",
				bindClientFn: (clientId) => window.serakkiStudio.backend.bindClientFn(clientId),
			}).pipe(Effect.orDie),
		),
	),
	Layer.provideMerge(NativeHostLayer),
);
